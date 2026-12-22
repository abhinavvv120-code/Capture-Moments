'use strict';

/* CaptureMoments notification Lambda (SNS subscriber).
 * Booking events published by server/aws.js arrive here through the SNS topic
 * captureMoments-booking-events. This handler logs a structured record to
 * CloudWatch Logs. To send real email, either:
 *   1. subscribe an email address directly to the SNS topic (demo-simple), or
 *   2. verify an Amazon SES identity and send from here with ses:SendEmail
 *      added to this function's least-privilege role.
 * Never log passwords, session tokens or personal booking notes.
 */
exports.handler = async (event) => {
  const records = event.Records || [];
  for (const record of records) {
    const message = record.Sns ? record.Sns.Message : '';
    let parsed = {};
    try { parsed = JSON.parse(message); } catch { /* keep defaults */ }
    console.log(JSON.stringify({
      service: 'capturemoments-notifications',
      event: parsed.event || 'unknown',
      bookingId: parsed.bookingId || null,
      status: parsed.status || null,
      timestamp: parsed.timestamp || null,
      notifyEmailConfigured: Boolean(process.env.NOTIFY_EMAIL)
    }));
  }
  return { ok: true, processed: records.length };
};
