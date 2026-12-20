'use strict';

const crypto = require('node:crypto');
const db = require('./db');
const { record: logNotification } = require('./notifier');
const { now, istDateString, isTomorrowOrLater, dateRange } = require('./clock');
const pricing = require('./pricing');

const ACTIVE = new Set(['WAITING_LIST', 'CONFIRMED']);
const TRANSITIONS = {
  WAITING_LIST: new Set(['CONFIRMED', 'CANCELLED']),
  CONFIRMED: new Set(['WAITING_LIST', 'COMPLETED', 'CANCELLED']),
  COMPLETED: new Set(),
  CANCELLED: new Set()
};

function fail(status, code, message, fields) {
  throw Object.assign(new Error(message), { status, code, fields });
}
function bookingDates(booking) { return dateRange(booking.eventDate, booking.days); }
function overlaps(first, second) {
  const a = new Set(bookingDates(first));
  return bookingDates(second).some((date) => a.has(date));
}
function appendHistory(booking, status, actorId, note) {
  if (!TRANSITIONS[booking.status]?.has(status)) fail(409, 'ILLEGAL_TRANSITION', `A booking cannot move from ${booking.status} to ${status}.`);
  booking.status = status;
  booking.updatedAt = now().toISOString();
  booking.history.push({ status, at: booking.updatedAt, actorId, note });
}
function cleanExpiredTokens(database) {
  const timestamp = now().toISOString();
  database.revokedTokens = database.revokedTokens.filter((item) => item.expiresAt > timestamp);
}
function findBooking(database, id, userId, admin = false) {
  const booking = database.bookings.find((item) => item.id === id);
  if (!booking || (!admin && booking.customerId !== userId)) fail(404, 'BOOKING_NOT_FOUND', 'Booking not found.');
  return booking;
}
function assertPhotographerFree(database, photographerId, proposed, exceptId) {
  const photographer = database.photographers.find((item) => item.id === photographerId);
  if (!photographer) fail(404, 'PHOTOGRAPHER_NOT_FOUND', 'Photographer not found.');
  const blocked = new Set(database.blockedDates.filter((item) => item.photographerId === photographerId).map((item) => item.date));
  if (bookingDates(proposed).some((date) => blocked.has(date))) fail(409, 'PHOTOGRAPHER_UNAVAILABLE', 'The photographer has an admin-blocked date in this range.');
  const busy = database.bookings.find((item) => item.id !== exceptId && item.assignedPhotographerId === photographerId && ACTIVE.has(item.status) && overlaps(item, proposed));
  if (busy) fail(409, 'PHOTOGRAPHER_UNAVAILABLE', 'The photographer is already assigned on one or more selected dates.');
  return photographer;
}

async function sweepMissedAdvances() {
  const timestamp = now();
  return db.mutate((database) => {
    let released = 0;
    for (const booking of database.bookings) {
      if (booking.status !== 'CONFIRMED' || booking.advanceReceived || !booking.advanceDueBy || new Date(booking.advanceDueBy) > timestamp) continue;
      booking.assignedPhotographerId = null;
      booking.advanceDueBy = null;
      appendHistory(booking, 'WAITING_LIST', 'system', 'Advance deadline passed; photographer released.');
      logNotification(database, 'advance-missed', booking);
      released += 1;
    }
    cleanExpiredTokens(database);
    return released;
  });
}

async function create(user, body) {
  if (!['eventType', 'eventDate', 'days', 'preferredPhotographerId', 'packageId', 'notes'].every((field) => Object.hasOwn(body, field))) fail(422, 'VALIDATION_ERROR', 'Required booking details are missing.');
  if (!isTomorrowOrLater(body.eventDate)) fail(422, 'INVALID_DATE', 'Choose an event date from tomorrow onward (IST).', { eventDate: 'Date must be tomorrow or later.' });
  if (typeof body.eventType !== 'string' || body.eventType.length > 60) fail(422, 'VALIDATION_ERROR', 'Choose a valid event type.');
  if (!Number.isInteger(body.days) || body.days < 1 || body.days > 7) fail(422, 'INVALID_DAYS', 'Booking length must be from 1 to 7 days.');
  if (typeof body.preferredPhotographerId !== 'string' || typeof body.packageId !== 'string') fail(422, 'VALIDATION_ERROR', 'Choose a photographer and package.');
  if (typeof body.notes !== 'undefined' && (typeof body.notes !== 'string' || body.notes.length > 1000)) fail(422, 'VALIDATION_ERROR', 'Notes must be 1,000 characters or fewer.');
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const photographer = database.photographers.find((item) => item.id === body.preferredPhotographerId);
    if (!photographer) fail(404, 'PHOTOGRAPHER_NOT_FOUND', 'Photographer not found.');
    if (!photographer.specialties.includes(body.eventType)) fail(422, 'EVENT_NOT_SUPPORTED', 'This photographer does not list that occasion.');
    const calculated = pricing.calculate(photographer, body.packageId, body.eventDate, body.days);
    const proposed = { eventDate: body.eventDate, days: body.days };
    const customerConflict = database.bookings.find((item) => item.customerId === user.id && ACTIVE.has(item.status) && overlaps(item, proposed));
    if (customerConflict) fail(409, 'CUSTOMER_DATE_CONFLICT', 'You already have an active booking on one or more selected dates.');
    const idDate = istDateString().slice(2).replaceAll('-', '');
    let id;
    do { id = `CM-${idDate}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`; }
    while (database.bookings.some((item) => item.id === id));
    const booking = { id, customerId: user.id,
      preferredPhotographerId: photographer.id, assignedPhotographerId: null, eventType: body.eventType,
      eventDate: body.eventDate, days: body.days, packageId: calculated.packageId, packageName: calculated.packageName,
      pricing: calculated, notes: body.notes || '', status: 'WAITING_LIST', advanceReceived: false, advanceDueBy: null,
      createdAt: now().toISOString(), updatedAt: now().toISOString(), history: [{ status: 'WAITING_LIST', at: now().toISOString(), actorId: user.id, note: 'Booking request submitted.' }] };
    database.bookings.push(booking);
    logNotification(database, 'created', booking);
    return booking;
  });
}

async function list(user) {
  await sweepMissedAdvances();
  const database = await db.read();
  return database.bookings.filter((item) => item.customerId === user.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
async function get(user, id) { await sweepMissedAdvances(); return findBooking(await db.read(), id, user.id); }

async function cancel(user, id, photographerInformed) {
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const booking = findBooking(database, id, user.id);
    if (booking.status === 'CONFIRMED' && photographerInformed !== true) fail(422, 'CONFIRM_PHOTOGRAPHER_INFORMED', 'Confirm that you have informed the photographer before cancelling.');
    const wasConfirmed = booking.status === 'CONFIRMED';
    const beforeEvent = booking.eventDate > istDateString();
    let note = 'Customer cancelled while on waiting list.';
    if (wasConfirmed) {
      if (booking.advanceReceived && beforeEvent) {
        booking.refundStatus = 'SIMULATED_FULL_REFUND';
        booking.refundAmount = booking.pricing.advance;
        booking.refundNote = 'Full simulated advance refund noted because cancellation occurred before the event.';
        booking.refundedAt = now().toISOString();
        note = 'Customer confirmed photographer was informed. Full simulated advance refund noted.';
      } else if (booking.advanceReceived) {
        booking.refundStatus = 'REVIEW_REQUIRED';
        booking.refundAmount = 0;
        booking.refundNote = 'Cancellation recorded on or after event date; review refund offline.';
        note = 'Customer confirmed photographer was informed. Refund requires manual review.';
      } else {
        booking.refundStatus = 'NONE';
        booking.refundAmount = 0;
        booking.refundNote = 'No advance was recorded, so no refund is due.';
        note = 'Customer confirmed photographer was informed. No advance was recorded.';
      }
    } else {
      booking.refundStatus = 'NONE';
      booking.refundAmount = 0;
      booking.refundNote = 'No advance was collected while on the waiting list.';
    }
    appendHistory(booking, 'CANCELLED', user.id, note);
    booking.assignedPhotographerId = null;
    booking.advanceDueBy = null;
    logNotification(database, 'cancelled', booking, { refundStatus: booking.refundStatus, refundAmount: booking.refundAmount });
    return booking;
  });
}

async function reschedule(user, id, body) {
  await sweepMissedAdvances();
  if (!isTomorrowOrLater(body.eventDate)) fail(422, 'INVALID_DATE', 'Choose an event date from tomorrow onward (IST).');
  if (!Number.isInteger(body.days) || body.days < 1 || body.days > 7) fail(422, 'INVALID_DAYS', 'Booking length must be from 1 to 7 days.');
  if (typeof body.returnToWaitingList !== 'undefined' && typeof body.returnToWaitingList !== 'boolean') fail(422, 'VALIDATION_ERROR', 'Confirm whether you accept returning to the waiting list.');
  return db.mutate((database) => {
    const booking = findBooking(database, id, user.id);
    if (!ACTIVE.has(booking.status)) fail(409, 'ILLEGAL_TRANSITION', 'Only active bookings can be rescheduled.');
    const candidate = { eventDate: body.eventDate, days: body.days };
    const conflict = database.bookings.find((item) => item.id !== id && item.customerId === user.id && ACTIVE.has(item.status) && overlaps(item, candidate));
    if (conflict) fail(409, 'CUSTOMER_DATE_CONFLICT', 'You already have an active booking on one or more selected dates.');
    if (booking.status === 'CONFIRMED') {
      try { assertPhotographerFree(database, booking.assignedPhotographerId, candidate, id); }
      catch (error) {
        if (error.code !== 'PHOTOGRAPHER_UNAVAILABLE' || body.returnToWaitingList !== true) throw error;
        appendHistory(booking, 'WAITING_LIST', user.id, 'Customer accepted return to waiting list because photographer is unavailable.');
        booking.assignedPhotographerId = null;
        booking.advanceDueBy = null;
      }
    }
    booking.eventDate = body.eventDate;
    booking.days = body.days;
    const photographer = database.photographers.find((item) => item.id === booking.preferredPhotographerId);
    booking.pricing = pricing.calculate(photographer, booking.packageId, body.eventDate, body.days);
    logNotification(database, 'rescheduled', booking);
    return booking;
  });
}

async function assign(admin, id, photographerId) {
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const booking = findBooking(database, id, null, true);
    if (booking.status !== 'WAITING_LIST') fail(409, 'ILLEGAL_TRANSITION', 'Only waiting-list bookings can be assigned.');
    const photographer = assertPhotographerFree(database, photographerId, booking, id);
    booking.assignedPhotographerId = photographer.id;
    booking.advanceDueBy = new Date(now().getTime() + 48 * 60 * 60 * 1000).toISOString();
    booking.advanceReceived = false;
    appendHistory(booking, 'CONFIRMED', admin.id, 'Admin assigned photographer; simulated advance due within 48 hours.');
    logNotification(database, 'assigned', booking, { photographerId });
    return booking;
  });
}

async function recordAdvanceByCustomer(user, id) {
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const booking = findBooking(database, id, user.id);
    if (booking.status !== 'CONFIRMED') fail(409, 'INVALID_STATUS', 'Advance can only be recorded for a confirmed booking.');
    if (booking.advanceReceived) fail(409, 'ALREADY_RECORDED', 'Advance has already been recorded.');
    booking.advanceReceived = true;
    booking.advanceReceivedAt = now().toISOString();
    booking.advanceRecordedBy = 'CUSTOMER';
    booking.history.push({ status: 'CONFIRMED', at: booking.advanceReceivedAt, actorId: user.id, note: 'Advance recorded by customer (simulated payment). Date locked.', event: 'advance-recorded' });
    booking.updatedAt = booking.advanceReceivedAt;
    logNotification(database, 'advance-recorded', booking, { recordedBy: 'CUSTOMER', amount: booking.pricing.advance, simulated: true });
    return booking;
  });
}

async function markAdvanceReceived(admin, id) {
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const booking = findBooking(database, id, null, true);
    if (booking.status !== 'CONFIRMED') fail(409, 'INVALID_STATUS', 'Advance can only be recorded for a confirmed booking.');
    if (booking.advanceReceived) fail(409, 'ALREADY_RECORDED', 'Advance has already been recorded.');
    booking.advanceReceived = true;
    booking.advanceReceivedAt = now().toISOString();
    booking.advanceRecordedBy = 'ADMIN';
    booking.history.push({ status: 'CONFIRMED', at: booking.advanceReceivedAt, actorId: admin.id, note: 'Advance received (simulated). Date locked.', event: 'advance-received' });
    booking.updatedAt = booking.advanceReceivedAt;
    logNotification(database, 'advance-recorded', booking, { recordedBy: 'ADMIN', amount: booking.pricing.advance, simulated: true });
    return booking;
  });
}

async function complete(admin, id) {
  await sweepMissedAdvances();
  return db.mutate((database) => {
    const booking = findBooking(database, id, null, true);
    appendHistory(booking, 'COMPLETED', admin.id, 'Admin marked booking completed.');
    logNotification(database, 'completed', booking);
    return booking;
  });
}

async function invoice(user, id) {
  const booking = await get(user, id);
  const database = await db.read();
  const photographer = database.photographers.find((item) => item.id === (booking.assignedPhotographerId || booking.preferredPhotographerId));
  return { booking, photographerName: photographer?.name || 'Photographer', amounts: pricing.bookingAmounts(booking) };
}

async function availability(photographerId, month) {
  await sweepMissedAdvances();
  if (!/^\d{4}-\d{2}$/.test(month || '')) fail(400, 'INVALID_MONTH', 'Month must use YYYY-MM format.');
  const database = await db.read();
  if (!database.photographers.some((item) => item.id === photographerId)) fail(404, 'PHOTOGRAPHER_NOT_FOUND', 'Photographer not found.');
  const prefix = `${month}-`;
  const busy = new Set(database.bookings.filter((item) => item.assignedPhotographerId === photographerId && ACTIVE.has(item.status)).flatMap(bookingDates).filter((date) => date.startsWith(prefix)));
  const blocked = new Set(database.blockedDates.filter((item) => item.photographerId === photographerId && item.date.startsWith(prefix)).map((item) => item.date));
  return { month, unavailable: [...new Set([...busy, ...blocked])].sort() };
}

async function adminBookings() { await sweepMissedAdvances(); return (await db.read()).bookings; }
async function blockDate(admin, photographerId, date, reason = '') {
  await sweepMissedAdvances();
  if (!isTomorrowOrLater(date)) fail(422, 'INVALID_DATE', 'Blocked dates must be tomorrow or later (IST).');
  if (typeof photographerId !== 'string' || typeof reason !== 'string' || reason.length > 200) fail(422, 'VALIDATION_ERROR', 'Check the blocked date details.');
  return db.mutate((database) => {
    if (!database.photographers.some((item) => item.id === photographerId)) fail(404, 'PHOTOGRAPHER_NOT_FOUND', 'Photographer not found.');
    const booking = database.bookings.find((item) => item.assignedPhotographerId === photographerId && ACTIVE.has(item.status) && bookingDates(item).includes(date));
    if (booking) fail(409, 'DATE_BOOKED', 'This date is already used by an active assigned booking.');
    if (!database.blockedDates.some((item) => item.photographerId === photographerId && item.date === date)) database.blockedDates.push({ id: crypto.randomUUID(), photographerId, date, reason: String(reason).slice(0, 200), createdBy: admin.id, createdAt: now().toISOString() });
    return database.blockedDates.filter((item) => item.photographerId === photographerId && item.date === date)[0];
  });
}
async function unblockDate(photographerId, date) {
  return db.mutate((database) => {
    const before = database.blockedDates.length;
    database.blockedDates = database.blockedDates.filter((item) => !(item.photographerId === photographerId && item.date === date));
    if (before === database.blockedDates.length) fail(404, 'BLOCK_NOT_FOUND', 'Blocked date not found.');
    return { removed: true };
  });
}

async function createReview(user, body) {
  await sweepMissedAdvances();
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5 || typeof body.text !== 'string' || body.text.trim().length < 5 || body.text.length > 1200) fail(422, 'VALIDATION_ERROR', 'Review needs 1–5 stars and 5–1,200 characters.');
  return db.mutate((database) => {
    const booking = findBooking(database, body.bookingId, user.id);
    if (!['CONFIRMED', 'COMPLETED'].includes(booking.status) || !booking.assignedPhotographerId) fail(403, 'REVIEW_NOT_ALLOWED', 'Reviews require a confirmed booking with an assigned photographer.');
    if (database.reviews.some((item) => item.bookingId === booking.id)) fail(409, 'REVIEW_EXISTS', 'This booking already has a review.');
    const review = { id: crypto.randomUUID(), bookingId: booking.id, customerId: user.id, photographerId: booking.assignedPhotographerId,
      author: user.name, rating: body.rating, text: body.text.trim(), createdAt: now().toISOString() };
    database.reviews.push(review);
    return review;
  });
}

module.exports = { ACTIVE, TRANSITIONS, sweepMissedAdvances, create, list, get, cancel, reschedule, assign,
  recordAdvanceByCustomer, markAdvanceReceived, complete, invoice, availability, adminBookings, blockDate, unblockDate, createReview };
