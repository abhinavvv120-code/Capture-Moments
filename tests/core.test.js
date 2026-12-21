'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');

const temporaryDatabase = path.join(os.tmpdir(), `capturemoments-test-${process.pid}-${Date.now()}.json`);
process.env.DB_FILE = temporaryDatabase;
process.env.ADMIN_EMAIL = '';
process.env.ADMIN_EMAILS = '';
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';

const db = require('../server/db');
const clock = require('../server/clock');
const pricing = require('../server/pricing');
const auth = require('../server/auth');
const security = require('../server/security');
const bookings = require('../server/bookings');
const staticFiles = require('../server/static');
const config = require('../server/config');
const { createSeed } = require('../data/seed');
const { start, handle } = require('../server/server');

let administrator;
let customers;
const fixedNow = new Date('2026-12-20T05:00:00.000Z'); // 10:30 IST on 20 Dec.

test('sample seed covers the required geography, events, galleries and package structure', async () => {
  const seed = createSeed();
  assert.equal(seed.photographers.length, 12);
  assert.equal(new Set(seed.photographers.map((item) => item.city)).size, 9);
  const allCities = new Set(seed.photographers.flatMap((item) => [item.city, ...item.serviceCities]));
  assert.equal(allCities.size, 19);
  for (const city of ['Visakhapatnam', 'Vijayawada', 'Mysuru', 'Coimbatore', 'Indore', 'Lucknow', 'Kolkata', 'Ahmedabad', 'Pune', 'Delhi']) {
    assert.ok(seed.photographers.filter((item) => item.city === city || item.serviceCities.includes(city)).length >= 2, `${city} needs coverage`);
  }
  for (const city of ['Tirupati', 'Hyderabad', 'Bengaluru', 'Chennai', 'Mumbai', 'Jaipur', 'Udaipur', 'Kochi', 'Goa']) {
    assert.ok(seed.photographers.some((item) => item.city === city), `${city} should be represented`);
  }
  for (const city of ['Hyderabad', 'Bengaluru', 'Mumbai']) {
    assert.equal(seed.photographers.filter((item) => item.city === city).length, 2);
  }
  for (const event of ['Wedding', 'Engagement', 'Haldi/Mehendi/Sangeet', 'Birthday', 'Baby Shower', 'Housewarming', 'Corporate', 'College Fest', 'Portrait', 'Product Shoot']) {
    assert.ok(seed.photographers.filter((item) => item.specialties.includes(event)).length >= 2, `${event} needs two photographers`);
  }
  for (const photographer of seed.photographers) {
    assert.equal(photographer.portfolio.length, 8);
    assert.equal(photographer.packages.length, 3);
    assert.deepEqual(photographer.packages.map((item) => item.hours), [4, 8, 12]);
    assert.equal(photographer.reviews, undefined, 'review summaries are derived from records');
    assert.ok(photographer.bio.split('.').filter(Boolean).length >= 2);
  }
  assert.equal(seed.reviews.length, 36);
  assert.ok(seed.reviews.every((item) => item.sample === true));
});

test('IST date validation and package pricing keep waiting-list due at zero', () => {
  const photographer = createSeed().photographers.find((item) => item.id === 'ananya-rao');
  clock.setClockForTests(() => new Date('2026-12-20T18:31:00.000Z')); // 00:01 on 21 Dec IST.
  assert.equal(clock.istDateString(), '2026-12-21');
  assert.equal(clock.isTomorrowOrLater('2026-12-21'), false);
  assert.equal(clock.isTomorrowOrLater('2026-12-22'), true);
  assert.equal(clock.isTomorrowOrLater('2026-02-30'), false);
  const quote = pricing.calculate(photographer, 'basic', '2026-12-22', 2);
  assert.equal(quote.total, photographer.packages[0].price * 2);
  assert.equal(quote.advance, Math.round(quote.total * 0.2));
  assert.equal(quote.dueWhileWaiting, 0);
  assert.equal(pricing.formatRupees(1234567), '₹12,34,567');
  assert.throws(() => pricing.calculate(photographer, 'basic', '2026-12-22', 8), /between 1 and 7/);
  clock.resetClock();
});

test('registration race yields one admin and auth supports hash, tamper, expiry and revocation', async (t) => {
  await fs.rm(temporaryDatabase, { force: true });
  await db.initialize(createSeed);
  const registrations = await Promise.all(Array.from({ length: 6 }, (_, index) => auth.register({
    name: `Sample Person ${index}`, email: `person${index}@example.test`, password: `securePass${index}7`
  })));
  const data = await db.read();
  assert.equal(data.users.filter((item) => item.role === 'ADMIN').length, 1);
  administrator = data.users.find((item) => item.role === 'ADMIN');
  customers = data.users.filter((item) => item.role === 'CUSTOMER');
  assert.ok(registrations.every((result) => result.token));
  const created = data.users[0];
  const registeredIndex = Number(created.name.split(' ').at(-1));
  const registeredPassword = `securePass${registeredIndex}7`;
  assert.notEqual(created.passwordHash, 'securePass07');
  assert.equal(await security.checkPassword('wrongPassword8', created.passwordSalt, created.passwordHash), false);
  assert.equal(await security.checkPassword(registeredPassword, created.passwordSalt, created.passwordHash), true);
  const validToken = security.signToken(created);
  assert.ok(await security.verifyToken(validToken));
  const tokenParts = validToken.split('.');
  tokenParts[2] = `${tokenParts[2][0] === 'A' ? 'B' : 'A'}${tokenParts[2].slice(1)}`;
  assert.equal(await security.verifyToken(tokenParts.join('.')), null);
  clock.setClockForTests(() => new Date('2026-12-20T05:00:00.000Z'));
  const expiring = security.signToken(created, 10);
  clock.setClockForTests(() => new Date('2026-12-20T05:00:11.000Z'));
  assert.equal(await security.verifyToken(expiring), null);
  clock.resetClock();

  const current = await security.verifyToken(validToken);
  await auth.logout(current);
  assert.equal(await security.verifyToken(validToken), null);

  const user = (await db.read()).users[0];
  const tokenBeforePasswordChange = security.signToken(user);
  const changeSession = { user, payload: { jti: 'password-session', exp: Math.floor(Date.now() / 1000) + 7000 } };
  const beforeVersion = user.tokenVersion;
  await auth.changePassword(changeSession, { currentPassword: registeredPassword, newPassword: 'changedPass88' });
  assert.equal((await db.read()).users[0].tokenVersion, beforeVersion + 1);
  const changedUser = (await db.read()).users[0];
  assert.equal(await security.checkPassword(registeredPassword, changedUser.passwordSalt, changedUser.passwordHash), false);
  assert.equal(await security.checkPassword('changedPass88', changedUser.passwordSalt, changedUser.passwordHash), true);
  assert.equal(await security.verifyToken(tokenBeforePasswordChange), null);
});

test('booking lifecycle, overlap checks, 48-hour release, cancellation and review gating', async () => {
  clock.setClockForTests(() => new Date(fixedNow));
  const data = await db.read();
  const photographerA = data.photographers.find((item) => item.id === 'ananya-rao');
  const photographerB = data.photographers.find((item) => item.id === 'meera-nair');
  const customerA = customers[0];
  const customerB = customers[1];
  const makeRequest = (user, photographer, eventDate) => bookings.create(user, {
    eventType: 'Wedding', eventDate, days: 1, preferredPhotographerId: photographer.id,
    packageId: 'basic', notes: ''
  });

  const first = await makeRequest(customerA, photographerA, '2026-12-21');
  assert.match(first.id, /^CM-261220-[A-F0-9]{4}$/);
  assert.equal(first.status, 'WAITING_LIST');
  assert.equal(pricing.bookingAmounts(first).amountDue, 0);
  await assert.rejects(bookings.createReview(customerA, { bookingId: first.id, rating: 5, text: 'A good day' }), { code: 'REVIEW_NOT_ALLOWED' });
  await assert.rejects(makeRequest(customerA, photographerB, '2026-12-21'), { code: 'CUSTOMER_DATE_CONFLICT' });
  await assert.rejects(bookings.create(customerB, {
    eventType: 'Wedding', eventDate: '2026-12-20', days: 1,
    preferredPhotographerId: photographerA.id, packageId: 'basic', notes: ''
  }), { code: 'INVALID_DATE' });
  await assert.rejects(bookings.create(customerB, {
    eventType: 'Wedding', eventDate: '2026-12-22', days: 8,
    preferredPhotographerId: photographerA.id, packageId: 'basic', notes: ''
  }), { code: 'INVALID_DAYS' });
  await assert.rejects(bookings.create(customerB, {
    eventType: 'Wedding', eventDate: '2026-12-22', days: 1,
    preferredPhotographerId: photographerA.id, packageId: 'missing', notes: ''
  }), { code: 'INVALID_PACKAGE' });

  const confirmed = await bookings.assign(administrator, first.id, photographerA.id);
  assert.equal(confirmed.status, 'CONFIRMED');
  assert.equal(new Date(confirmed.advanceDueBy).getTime() - fixedNow.getTime(), 48 * 60 * 60 * 1000);
  assert.equal(pricing.bookingAmounts(confirmed).advance, Math.round(confirmed.pricing.total * 0.2));
  await assert.rejects(bookings.assign(administrator, first.id, photographerB.id), { code: 'ILLEGAL_TRANSITION' });
  await assert.rejects(bookings.cancel(customerA, first.id, false), { code: 'CONFIRM_PHOTOGRAPHER_INFORMED' });

  const second = await makeRequest(customerB, photographerB, '2026-12-23');
  const secondConfirmed = await bookings.assign(administrator, second.id, photographerB.id);
  clock.setClockForTests(() => new Date(new Date(secondConfirmed.advanceDueBy).getTime() + 1));
  await bookings.list(customerB);
  const released = await bookings.get(customerB, second.id);
  assert.equal(released.status, 'WAITING_LIST');
  assert.equal(released.assignedPhotographerId, null);
  assert.equal(released.history.at(-1).note, 'Advance deadline passed; photographer released.');
  const waitingCancellation = await bookings.cancel(customerB, second.id, false);
  assert.equal(waitingCancellation.status, 'CANCELLED');
  clock.setClockForTests(() => new Date(fixedNow));

  const third = await makeRequest(customerB, photographerB, '2026-12-24');
  const thirdConfirmed = await bookings.assign(administrator, third.id, photographerB.id);
  await assert.rejects(bookings.assign(administrator, third.id, photographerB.id), { code: 'ILLEGAL_TRANSITION' });
  const fourth = await makeRequest(customers[2], photographerA, '2026-12-26');
  await bookings.assign(administrator, fourth.id, photographerA.id);
  const fifth = await makeRequest(customers[4], photographerA, '2026-12-24');
  await bookings.assign(administrator, fifth.id, photographerA.id);
  await assert.rejects(bookings.reschedule(customers[2], fourth.id, { eventDate: '2026-12-24', days: 1 }), { code: 'PHOTOGRAPHER_UNAVAILABLE' });
  const movedToQueue = await bookings.reschedule(customers[2], fourth.id, { eventDate: '2026-12-24', days: 1, returnToWaitingList: true });
  assert.equal(movedToQueue.status, 'WAITING_LIST');

  await bookings.markAdvanceReceived(administrator, thirdConfirmed.id);
  const sampleReview = await bookings.createReview(customerB, { bookingId: thirdConfirmed.id, rating: 5, text: 'Thoughtful and kind.' });
  assert.equal(sampleReview.rating, 5);
  await assert.rejects(bookings.createReview(customerB, { bookingId: thirdConfirmed.id, rating: 5, text: 'Second review.' }), { code: 'REVIEW_EXISTS' });
  const completed = await bookings.complete(administrator, thirdConfirmed.id);
  assert.equal(completed.status, 'COMPLETED');
  await assert.rejects(bookings.complete(administrator, second.id), { code: 'ILLEGAL_TRANSITION' });
  const cancelled = await bookings.cancel(customerA, first.id, true);
  assert.equal(cancelled.status, 'CANCELLED');
  await assert.rejects(bookings.cancel(customerA, first.id, true), { code: 'ILLEGAL_TRANSITION' });
  clock.resetClock();
});

test('blocked dates and availability are enforced for assignment', async () => {
  clock.setClockForTests(() => new Date(fixedNow));
  const data = await db.read();
  const photographer = data.photographers.find((item) => item.id === 'kabir-khan');
  const block = await bookings.blockDate(administrator, photographer.id, '2026-12-27', 'Personal leave');
  assert.equal(block.date, '2026-12-27');
  const request = await bookings.create(customers[3], {
    eventType: 'Engagement', eventDate: '2026-12-27', days: 1,
    preferredPhotographerId: photographer.id, packageId: 'basic', notes: ''
  });
  await assert.rejects(bookings.assign(administrator, request.id, photographer.id), { code: 'PHOTOGRAPHER_UNAVAILABLE' });
  const available = await bookings.availability(photographer.id, '2026-12');
  assert.ok(available.unavailable.includes('2026-12-27'));
  await bookings.unblockDate(photographer.id, '2026-12-27');
  clock.resetClock();
});

test('input validation, fuzz, rate limits, headers, path rules and template escaping', async () => {
  async function body(value) { return security.readJson(Readable.from([Buffer.from(value)])); }
  await assert.rejects(body('{bad'), { code: 'INVALID_JSON' });
  await assert.rejects(body('{"__proto__":"x"}'), { code: 'INVALID_FIELD' });
  await assert.rejects(body('{"constructor":{"prototype":{"polluted":true}}}'), { code: 'INVALID_FIELD' });
  await assert.rejects(body(JSON.stringify({ text: 'x'.repeat(110_000) })), { code: 'BODY_TOO_LARGE' });
  const oddUnicode = await body(JSON.stringify({ text: '𝌆🪷\u2028\u2029' }));
  assert.equal(oddUnicode.text, '𝌆🪷\u2028\u2029');

  const headers = new Map();
  security.securityHeaders({ setHeader: (name, value) => headers.set(name, value) });
  assert.match(headers.get('Content-Security-Policy'), /default-src 'self'/);
  assert.match(headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'DENY');
  const request = { headers: {}, socket: { remoteAddress: 'test-auth-limit' } };
  for (let index = 0; index < 10; index += 1) assert.equal(security.rateLimit(request, true).allowed, true);
  assert.equal(security.rateLimit(request, true).allowed, false);
  const general = { headers: {}, socket: { remoteAddress: 'test-general-limit' } };
  for (let index = 0; index < 120; index += 1) assert.equal(security.rateLimit(general, false).allowed, true);
  assert.equal(security.rateLimit(general, false).allowed, false);

  assert.equal(staticFiles.resolvePublicPath('/index.html') !== null, true);
  assert.equal(staticFiles.resolvePublicPath('/../data/database.json'), null);
  assert.equal(staticFiles.resolvePublicPath('/%2e%2e/.env'), null);
  assert.equal(staticFiles.resolvePublicPath('/.env'), null);
  assert.equal(staticFiles.resolvePublicPath('/data/database.json'), path.resolve(config.publicDir, 'data/database.json'));
  assert.equal(security.escapeHTML('<script>alert("x")</script>'), '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
  assert.doesNotMatch(JSON.stringify(security.errorResponse(new Error('internal'))), /stack|capturemoments-test/i);
  assert.equal(security.passwordIsValid('short1'), false);
  assert.equal(security.passwordIsValid('longPassword1'), true);
});

test('HTTP server serves static content, health metadata, structured errors and cookie sessions', async (t) => {
  process.env.PORT = '0';
  process.env.HOST = '127.0.0.1';
  const server = await start();
  if (!server.address()) await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).version, config.version);
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.ok(page.headers.get('etag'));
    const notFound = await fetch(`${base}/api/not-a-route`);
    assert.equal(notFound.status, 404);
    assert.deepEqual((await notFound.json()).error.code, 'NOT_FOUND');
    const register = await fetch(`${base}/api/auth/register`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Integration User', email: `http-${process.pid}@example.test`, password: 'integrationPass19' })
    });
    assert.equal(register.status, 201);
    const cookie = register.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: cookie.split(';')[0] } });
    assert.equal((await me.json()).user.name, 'Integration User');
  } catch (error) {
    if (error.cause?.code === 'EACCES') {
      t.skip('This execution environment blocks localhost network connections.');
      return;
    }
    throw error;
  } finally {
    if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('request handler returns health and static files with required headers without a network socket', async () => {
  function fakeResponse() {
    return {
      headers: new Map(), status: 200, body: '', headersSent: false,
      setHeader(name, value) { this.headers.set(name.toLowerCase(), value); },
      writeHead(status, headers = {}) {
        this.status = status;
        for (const [name, value] of Object.entries(headers)) this.setHeader(name, value);
        this.headersSent = true;
      },
      end(body = '') { this.body = body; this.headersSent = true; },
      destroy() { this.destroyed = true; }
    };
  }
  const request = (url) => ({ method: 'GET', url, headers: { host: 'localhost' }, socket: { remoteAddress: 'handler-test' } });
  const health = fakeResponse();
  await handle(request('/api/health'), health);
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.body).version, config.version);
  assert.match(health.headers.get('content-security-policy'), /default-src 'self'/);
  const page = fakeResponse();
  await handle(request('/'), page);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.ok(page.headers.get('etag'));
  const forbidden = fakeResponse();
  await handle(request('/.env'), forbidden);
  assert.equal(forbidden.status, 404);
});

test('V7: sort menu, cities API, login persistence and auth rate limit scope', async () => {
  const index = await fs.readFile(path.resolve(__dirname, '..', 'public', 'index.html'), 'utf8');
  const sortMenu = index.match(/<select id="grid-sort">([\s\S]*?)<\/select>/)[1];
  assert.doesNotMatch(sortMenu, /Name|Language/i);
  assert.match(sortMenu, /value="rating"/);
  assert.match(sortMenu, /value="price-low"/);
  assert.match(sortMenu, /value="price-high"/);
  const server = await start();
  if (!server.address()) await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const cities = await (await fetch(`${base}/api/cities`)).json();
    assert.equal(cities.cities.length, 19);
    assert.ok(cities.cities.every((city) => city.photographerCount >= 1));
    const pune = await (await fetch(`${base}/api/photographers?city=Pune&sort=price-high`)).json();
    assert.ok(pune.photographers.length >= 2);
    assert.ok(pune.photographers.every((item) => item.city === 'Pune' || item.serviceCities.includes('Pune')));
    const prices = pune.photographers.map((item) => item.fromPrice);
    assert.deepEqual(prices, [...prices].sort((a, b) => b - a));
    // Page-load identity checks must not consume the strict login bucket.
    for (let index2 = 0; index2 < 15; index2 += 1) assert.equal((await fetch(`${base}/api/auth/me`)).status, 200);
    const email = `v7-${process.pid}@example.test`;
    const register = await fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'V7 User', email: ` ${email} `, password: 'v7Pass123' }) });
    assert.equal(register.status, 201);
    const wrong = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'wrongPass1' }) });
    assert.equal(wrong.status, 401);
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' }, body: JSON.stringify({ email, password: 'v7Pass123' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie, /SameSite=Lax/);
    assert.match(cookie, /Secure/);
    const me = await fetch(`${base}/api/auth/me`, { headers: { cookie: cookie.split(';')[0] } });
    assert.equal((await me.json()).user.email, email);
    const logout = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { cookie: cookie.split(';')[0], 'content-type': 'application/json' }, body: '{}' });
    assert.equal(logout.status, 200);
    const after = await fetch(`${base}/api/auth/me`, { headers: { cookie: cookie.split(';')[0] } });
    assert.equal((await after.json()).user, null);
    const profile = await (await fetch(`${base}/api/photographers/ananya-rao`)).json();
    assert.equal(profile.photographer.portfolio.length, 8);
    assert.ok(profile.photographer.portfolio.every((photo) => photo.src && photo.caption));
  } finally {
    if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('version is defined once and README matches the package value', async () => {
  const packageJson = JSON.parse(await fs.readFile(path.resolve(__dirname, '..', 'package.json'), 'utf8'));
  const readme = await fs.readFile(path.resolve(__dirname, '..', 'README.md'), 'utf8');
  const index = await fs.readFile(path.resolve(__dirname, '..', 'public', 'index.html'), 'utf8');
  const appSource = await fs.readFile(path.resolve(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');
  assert.match(readme, new RegExp(`Version: ${packageJson.version.replaceAll('.', '\\.')}`));
  assert.equal(config.version, packageJson.version);
  assert.match(index, /id="footer-version"/);
  assert.match(appSource, /updateFooter\(version\)/);
  assert.match(appSource, /CaptureMoments v\$\{version\}/);
});

test.after(async () => {
  clock.resetClock();
  await db.waitForWrites();
  await fs.rm(temporaryDatabase, { force: true });
  for (const filename of await fs.readdir(os.tmpdir())) {
    if (filename.startsWith(`capturemoments-test-${process.pid}-`) && filename.endsWith('.tmp')) {
      await fs.rm(path.join(os.tmpdir(), filename), { force: true });
    }
  }
});
