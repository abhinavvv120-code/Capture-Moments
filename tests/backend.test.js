'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const temporaryDatabase = path.join(os.tmpdir(), `capturemoments-backend-${process.pid}-${Date.now()}.json`);
process.env.DB_FILE = temporaryDatabase;
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_EMAILS = '';
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';

const config = require('../server/config');
const db = require('../server/db');
const clock = require('../server/clock');
const auth = require('../server/auth');
const pricing = require('../server/pricing');
const bookings = require('../server/bookings');
const security = require('../server/security');
const { createSeed } = require('../data/seed');
const { start } = require('../server/server');

const fixedNow = new Date('2026-12-20T05:00:00.000Z'); // 10:30 IST on 20 Dec.

function cookieHeader(response) {
  const raw = response.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : '';
}

test('parseAdminEmails trims, lowercases, deduplicates, filters invalid entries, and caps ADMIN_EMAILS at 8', () => {
  const list = [
    '  Member1@Example.test ',
    'member2@example.test',
    'MEMBER1@EXAMPLE.TEST',
    'not-an-email',
    'member3@example.test',
    'member4@example.test',
    'member5@example.test',
    'member6@example.test',
    'member7@example.test',
    'member8@example.test',
    'member9-ignored@example.test',
    'member10-ignored@example.test'
  ].join(',');
  const parsed = config.parseAdminEmails('  Primary@Example.test ', list);
  assert.equal(parsed.length, 9);
  assert.equal(parsed[0], 'primary@example.test');
  assert.ok(parsed.includes('member8@example.test'));
  assert.ok(!parsed.includes('member9-ignored@example.test'));
  assert.ok(!parsed.includes('member10-ignored@example.test'));
  assert.ok(!parsed.includes('not-an-email'));
});

test('fresh database auto-seeds photographers, occasions, cities, packages, and sample reviews', async () => {
  await fs.rm(temporaryDatabase, { force: true });
  await db.initialize(createSeed);
  const data = await db.read();
  assert.equal(data.photographers.length, 12);
  assert.ok(new Set(data.photographers.map((p) => p.city)).size >= 9);
  assert.ok(new Set(data.photographers.flatMap((p) => p.specialties)).size >= 10);
  assert.ok(data.photographers.every((p) => p.packages.length === 3));
  assert.equal(data.reviews.length, 36);
});

test('8-member ADMIN_EMAILS grants admin on registration and promotes existing customer on login', async () => {
  const memberEmails = Array.from({ length: 8 }, (_, index) => `team${index + 1}@example.test`);
  process.env.ADMIN_EMAIL = '';
  process.env.ADMIN_EMAILS = memberEmails.join(', ');

  for (let i = 0; i < memberEmails.length; i += 1) {
    const res = await auth.register({
      name: `Team Admin ${i + 1}`,
      email: i === 0 ? memberEmails[i].toUpperCase() : memberEmails[i],
      password: `adminPass${i + 1}9`
    });
    assert.equal(res.user.role, 'ADMIN', `${memberEmails[i]} should register as ADMIN`);
    const verified = await security.verifyToken(res.token);
    assert.equal(verified.user.role, 'ADMIN');
  }

  // Non-listed email registers as CUSTOMER.
  const regular = await auth.register({
    name: 'Regular Customer',
    email: 'regular@example.test',
    password: 'customerPass19'
  });
  assert.equal(regular.user.role, 'CUSTOMER');

  // Late-added email that was already registered as CUSTOMER gets promoted on next login.
  const promoteTarget = await auth.register({
    name: 'Late Member',
    email: 'late-member@example.test',
    password: 'lateMemberPass19'
  });
  assert.equal(promoteTarget.user.role, 'CUSTOMER');

  process.env.ADMIN_EMAIL = 'late-member@example.test';
  const promotedLogin = await auth.login({
    email: 'Late-Member@Example.test',
    password: 'lateMemberPass19'
  });
  assert.equal(promotedLogin.user.role, 'ADMIN');
  const verifiedPromoted = await security.verifyToken(promotedLogin.token);
  assert.equal(verifiedPromoted.user.role, 'ADMIN');
  const stored = (await db.read()).users.find((u) => u.email === 'late-member@example.test');
  assert.equal(stored.role, 'ADMIN');
  assert.ok(stored.promotedAt);

  process.env.ADMIN_EMAIL = '';
  process.env.ADMIN_EMAILS = '';
});

test('full payment flow over HTTP: waiting list, assign, customer advance lock, ownership check, complete, invoice, refund, and 48h missed release', async (t) => {
  clock.setClockForTests(() => new Date(fixedNow));
  process.env.ADMIN_EMAIL = 'flow-admin@example.test';
  process.env.ADMIN_EMAILS = '';
  process.env.PORT = '0';
  process.env.HOST = '127.0.0.1';

  const captured = [];
  const originalWrite = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk, ...args) => {
    captured.push(String(chunk));
    return originalWrite(chunk, ...args);
  };

  let server;
  try {
    server = await start();
    if (!server.address()) await new Promise((resolve) => server.once('listening', resolve));
    const banner = captured.join('');
    assert.match(banner, /Local:\s+http:\/\/localhost:\d+/);
    assert.match(banner, /Wi-Fi:\s+http:\/\/[^:]+:\d+/);
    assert.match(banner, /ipconfig/);
    assert.match(banner, /ipconfig getifaddr en0/);

    const base = `http://127.0.0.1:${server.address().port}`;
    const postJson = (url, body, cookie = '') => fetch(`${base}${url}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body)
    });

    // Unauthenticated call rejected.
    const unauthAdvance = await postJson('/api/bookings/missing/record-advance', {});
    assert.equal(unauthAdvance.status, 401);

    // Register admin + two customers.
    const adminRes = await postJson('/api/auth/register', { name: 'Flow Admin', email: 'flow-admin@example.test', password: 'flowAdminPass19' });
    assert.equal(adminRes.status, 201);
    const adminCookie = cookieHeader(adminRes);

    const custARes = await postJson('/api/auth/register', { name: 'Customer One', email: 'cust-one@example.test', password: 'customerOne19' });
    assert.equal(custARes.status, 201);
    const custACookie = cookieHeader(custARes);

    const custBRes = await postJson('/api/auth/register', { name: 'Customer Two', email: 'cust-two@example.test', password: 'customerTwo19' });
    assert.equal(custBRes.status, 201);
    const custBCookie = cookieHeader(custBRes);

    // 1. Customer books -> WAITING_LIST, due now = 0.
    const createRes = await postJson('/api/bookings', {
      eventType: 'Wedding', eventDate: '2026-12-25', days: 1,
      preferredPhotographerId: 'ananya-rao', packageId: 'basic', notes: 'Morning muhurtham'
    }, custACookie);
    assert.equal(createRes.status, 201);
    const createdBooking = (await createRes.json()).booking;
    assert.equal(createdBooking.status, 'WAITING_LIST');
    assert.equal(pricing.bookingAmounts(createdBooking).amountDue, 0);

    // Regular customer cannot access admin assign route.
    const forbiddenAssign = await postJson(`/api/admin/bookings/${createdBooking.id}/assign`, { photographerId: 'ananya-rao' }, custACookie);
    assert.equal(forbiddenAssign.status, 403);

    // 2. Admin assigns -> CONFIRMED, 20% advance due with 48-hour deadline.
    const assignRes = await postJson(`/api/admin/bookings/${createdBooking.id}/assign`, { photographerId: 'ananya-rao' }, adminCookie);
    assert.equal(assignRes.status, 200);
    const confirmed = (await assignRes.json()).booking;
    assert.equal(confirmed.status, 'CONFIRMED');
    assert.equal(new Date(confirmed.advanceDueBy).getTime() - fixedNow.getTime(), 48 * 60 * 60 * 1000);
    assert.equal(pricing.bookingAmounts(confirmed).amountDue, confirmed.pricing.advance);

    // Another customer cannot record advance on Customer One's booking.
    const wrongOwner = await postJson(`/api/bookings/${createdBooking.id}/record-advance`, {}, custBCookie);
    assert.equal(wrongOwner.status, 404);

    // 3. Customer records simulated advance -> locked, amountDue = 0.
    const advanceRes = await postJson(`/api/bookings/${createdBooking.id}/record-advance`, {}, custACookie);
    assert.equal(advanceRes.status, 200);
    const locked = (await advanceRes.json()).booking;
    assert.equal(locked.advanceReceived, true);
    assert.equal(locked.advanceRecordedBy, 'CUSTOMER');
    assert.equal(pricing.bookingAmounts(locked).amountDue, 0);

    // Duplicate advance click blocked.
    const dupRes = await postJson(`/api/bookings/${createdBooking.id}/record-advance`, {}, custACookie);
    assert.equal(dupRes.status, 409);
    assert.equal((await dupRes.json()).error.code, 'ALREADY_RECORDED');

    // Notification logged.
    const notices = (await db.read()).notifications;
    assert.ok(notices.some((n) => n.event === 'advance-recorded' && n.payload.bookingId === createdBooking.id && n.payload.recordedBy === 'CUSTOMER'));

    // 4. Admin marks COMPLETED -> 80% balance shown on invoice.
    const completeRes = await postJson(`/api/admin/bookings/${createdBooking.id}/complete`, {}, adminCookie);
    assert.equal(completeRes.status, 200);
    const invRes = await fetch(`${base}/api/bookings/${createdBooking.id}/invoice`, { headers: { cookie: custACookie } });
    assert.equal(invRes.status, 200);
    const inv = await invRes.json();
    const expectedBalance = inv.booking.pricing.total - inv.booking.pricing.advance;
    assert.equal(inv.amounts.total, inv.booking.pricing.total);
    assert.equal(inv.amounts.advancePaid, inv.booking.pricing.advance);
    assert.equal(inv.amounts.balance, expectedBalance);
    assert.equal(inv.amounts.amountDue, expectedBalance);

    // 5. Pre-event cancellation after advance -> full simulated refund note on booking & invoice.
    const refundCreate = await postJson('/api/bookings', {
      eventType: 'Baby Shower', eventDate: '2026-12-28', days: 1,
      preferredPhotographerId: 'meera-nair', packageId: 'basic', notes: ''
    }, custBCookie);
    assert.equal(refundCreate.status, 201);
    const refundBooking = (await refundCreate.json()).booking;
    await postJson(`/api/admin/bookings/${refundBooking.id}/assign`, { photographerId: 'meera-nair' }, adminCookie);
    await postJson(`/api/bookings/${refundBooking.id}/record-advance`, {}, custBCookie);
    const cancelRes = await postJson(`/api/bookings/${refundBooking.id}/cancel`, { photographerInformed: true }, custBCookie);
    assert.equal(cancelRes.status, 200);
    const cancelled = (await cancelRes.json()).booking;
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(cancelled.refundStatus, 'SIMULATED_FULL_REFUND');
    assert.equal(cancelled.refundAmount, cancelled.pricing.advance);
    assert.match(cancelled.refundNote, /Full simulated advance refund/i);
    const refundInv = await (await fetch(`${base}/api/bookings/${refundBooking.id}/invoice`, { headers: { cookie: custBCookie } })).json();
    assert.equal(refundInv.amounts.refundAmount, cancelled.pricing.advance);
    assert.match(refundInv.amounts.refundNote, /Full simulated advance refund/i);

    // 6. Missed 48-hour deadline -> photographer released back to WAITING_LIST, late advance blocked.
    const missedCreate = await postJson('/api/bookings', {
      eventType: 'Portrait', eventDate: '2026-12-30', days: 1,
      preferredPhotographerId: 'kabir-khan', packageId: 'basic', notes: ''
    }, custBCookie);
    assert.equal(missedCreate.status, 201);
    const missedBooking = (await missedCreate.json()).booking;
    const missedAssign = await (await postJson(`/api/admin/bookings/${missedBooking.id}/assign`, { photographerId: 'kabir-khan' }, adminCookie)).json();
    clock.setClockForTests(() => new Date(new Date(missedAssign.booking.advanceDueBy).getTime() + 1000));
    const reLoginRes = await postJson('/api/auth/login', { email: 'cust-two@example.test', password: 'customerTwo19' });
    assert.equal(reLoginRes.status, 200);
    const refreshedCustBCookie = cookieHeader(reLoginRes);
    const lateAdvanceRes = await postJson(`/api/bookings/${missedBooking.id}/record-advance`, {}, refreshedCustBCookie);
    assert.equal(lateAdvanceRes.status, 409);
    assert.equal((await lateAdvanceRes.json()).error.code, 'INVALID_STATUS');
    const afterRelease = await (await fetch(`${base}/api/bookings/${missedBooking.id}`, { headers: { cookie: refreshedCustBCookie } })).json();
    assert.equal(afterRelease.booking.status, 'WAITING_LIST');
    assert.equal(afterRelease.booking.assignedPhotographerId, null);
    assert.ok((await db.read()).notifications.some((n) => n.event === 'advance-missed' && n.payload.bookingId === missedBooking.id));
  } catch (error) {
    if (error.cause?.code === 'EACCES') {
      t.skip('This execution environment blocks localhost network connections.');
      return;
    }
    throw error;
  } finally {
    process.stdout.write = originalWrite;
    clock.resetClock();
    process.env.ADMIN_EMAIL = '';
    process.env.ADMIN_EMAILS = '';
    if (server && server.listening) await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
});

test.after(async () => {
  clock.resetClock();
  await db.waitForWrites();
  await fs.rm(temporaryDatabase, { force: true });
  for (const filename of await fs.readdir(os.tmpdir())) {
    if (filename.startsWith(`capturemoments-backend-${process.pid}-`) && filename.endsWith('.tmp')) {
      await fs.rm(path.join(os.tmpdir(), filename), { force: true });
    }
  }
});
