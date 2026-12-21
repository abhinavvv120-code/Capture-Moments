'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const temporaryDatabase = path.join(os.tmpdir(), `capturemoments-admin-test-${process.pid}-${Date.now()}.json`);
process.env.DB_FILE = temporaryDatabase;
// Eight test-only admin emails (fixtures, not real members).
const adminEmails = Array.from({ length: 8 }, (_, index) => `member${index + 1}@example.test`);
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_EMAILS = adminEmails.join(', ');
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';

const db = require('../server/db');
const clock = require('../server/clock');
const pricing = require('../server/pricing');
const auth = require('../server/auth');
const bookings = require('../server/bookings');
const config = require('../server/config');
const { createSeed } = require('../data/seed');

test('8 listed emails all become admin; unlisted stays customer; login promotes', async () => {
  await fs.rm(temporaryDatabase, { force: true });
  await db.initialize(createSeed);
  assert.equal(config.adminEmails.length, 8);

  for (const [index, email] of adminEmails.entries()) {
    const result = await auth.register({ name: `Member ${index + 1}`, email, password: `securePass${index}7` });
    assert.equal(result.user.role, 'ADMIN', `${email} should be admin`);
  }
  const customer = await auth.register({ name: 'Regular Customer', email: 'customer@example.test', password: 'securePass99' });
  assert.equal(customer.user.role, 'CUSTOMER');
  assert.equal((await db.read()).users.filter((item) => item.role === 'ADMIN').length, 8);

  // Simulate an account created before its email was added to ADMIN_EMAILS:
  // downgrade one admin in the store, then login must promote it back.
  await db.mutate((database) => {
    database.users.find((item) => item.email === adminEmails[0]).role = 'CUSTOMER';
  });
  const relogin = await auth.login({ email: adminEmails[0], password: 'securePass07' });
  assert.equal(relogin.user.role, 'ADMIN');
});

test('simulated money flow: waiting ₹0 -> assign -> 20% advance -> locked -> 80% balance invoice', async () => {
  clock.setClockForTests(() => new Date('2026-12-20T05:00:00.000Z'));
  const data = await db.read();
  const admin = data.users.find((item) => item.role === 'ADMIN');
  const customer = data.users.find((item) => item.email === 'customer@example.test');
  const other = data.users.find((item) => item.email === adminEmails[1]);
  const photographer = data.photographers.find((item) => item.id === 'ananya-rao');

  const booking = await bookings.create(customer, {
    eventType: 'Wedding', eventDate: '2026-12-25', days: 1,
    preferredPhotographerId: photographer.id, packageId: 'basic', notes: ''
  });
  assert.equal(pricing.bookingAmounts(booking).amountDue, 0, 'nothing due while waiting');

  await assert.rejects(bookings.recordAdvance(customer, booking.id), { code: 'INVALID_STATUS' });

  const confirmed = await bookings.assign(admin, booking.id, photographer.id);
  const amounts = pricing.bookingAmounts(confirmed);
  assert.equal(amounts.advance, Math.round(amounts.total * 0.2));
  assert.equal(amounts.amountDue, amounts.advance);
  assert.equal(amounts.balance, amounts.total - amounts.advance);

  await assert.rejects(bookings.recordAdvance(other, booking.id), { code: 'BOOKING_NOT_FOUND' });

  const paid = await bookings.recordAdvance(customer, booking.id);
  assert.equal(paid.advanceReceived, true);
  assert.ok(paid.history.at(-1).note.includes('simulated'));
  await assert.rejects(bookings.recordAdvance(customer, booking.id), { code: 'ALREADY_RECORDED' });

  const invoice = await bookings.invoice(customer, booking.id);
  assert.equal(invoice.amounts.advanceReceived, true);
  assert.equal(invoice.amounts.amountDue, invoice.amounts.balance, 'balance 80% due after advance');

  const completed = await bookings.complete(admin, booking.id);
  assert.equal(completed.status, 'COMPLETED');
  const notices = (await db.read()).notifications.filter((item) => item.payload.bookingId === booking.id);
  assert.ok(notices.some((item) => item.event === 'advance-received'), 'SNS-simulated advance event logged');
  clock.resetClock();
});
