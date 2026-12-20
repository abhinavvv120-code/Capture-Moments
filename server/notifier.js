'use strict';

const { randomUUID } = require('node:crypto');
const { now } = require('./clock');
const db = require('./db');

const TOPIC_ARN = 'arn:aws:sns:ap-south-1:123456789012:captureMoments-booking-events';
const ALLOWED_EVENTS = new Set(['created', 'assigned', 'advance-recorded', 'advance-missed', 'cancelled', 'rescheduled', 'completed']);

function record(database, event, booking, details = {}) {
  if (!ALLOWED_EVENTS.has(event)) throw new TypeError(`Unsupported notification event: ${event}`);
  const notification = {
    id: randomUUID(), topicArn: TOPIC_ARN, event, timestamp: now().toISOString(),
    payload: { bookingId: booking.id, customerId: booking.customerId, status: booking.status, ...details }
  };
  database.notifications.push(notification);
  return notification;
}

async function notify(event, booking, details = {}) {
  return db.mutate((database) => record(database, event, booking, details));
}

module.exports = { TOPIC_ARN, record, notify };
