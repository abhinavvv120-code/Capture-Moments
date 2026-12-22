'use strict';

const { randomUUID } = require('node:crypto');
const { now } = require('./clock');
const db = require('./db');
const aws = require('./aws');

const TOPIC_ARN = process.env.SNS_TOPIC_ARN || 'simulated:local-notification-log (set SNS_TOPIC_ARN to publish to Amazon SNS)';
const ALLOWED_EVENTS = new Set(['created', 'assigned', 'advance-received', 'advance-missed', 'cancelled', 'rescheduled', 'completed']);

function record(database, event, booking, details = {}) {
  if (!ALLOWED_EVENTS.has(event)) throw new TypeError(`Unsupported notification event: ${event}`);
  const notification = {
    id: randomUUID(), topicArn: aws.snsTopicArn() || TOPIC_ARN, event, timestamp: now().toISOString(),
    delivery: aws.snsTopicArn() ? 'sns-queued' : 'simulated',
    payload: { bookingId: booking.id, customerId: booking.customerId, status: booking.status, ...details }
  };
  database.notifications.push(notification);
  // Publish to SNS after the booking transaction commits. Fire-and-forget:
  // a publish failure falls back to the local log and never breaks a booking.
  if (aws.snsTopicArn()) {
    setImmediate(() => {
      aws.publishNotification(notification).then((result) => db.mutate((stored) => {
        const entry = stored.notifications.find((item) => item.id === notification.id);
        if (entry) {
          entry.delivery = result.delivered ? 'sns' : 'simulated-fallback';
          if (result.messageId) entry.snsMessageId = result.messageId;
          if (result.reason) entry.deliveryNote = result.reason;
        }
      })).catch((error) => process.stderr.write(`SNS notification failed: ${error.message}\n`));
    });
  }
  return notification;
}

async function notify(event, booking, details = {}) {
  return db.mutate((database) => record(database, event, booking, details));
}

module.exports = { TOPIC_ARN, record, notify };
