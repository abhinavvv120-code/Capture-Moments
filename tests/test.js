'use strict';
/**
 * CaptureMoments Final — end-to-end API tests.
 * Spawns the real server on a free port with a throwaway temp database,
 * then exercises the full contract over HTTP with Node's built-in fetch.
 * Run with: npm test   (exit code 0 = all assertions passed)
 */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

let passed = 0;
let failed = 0;
const failures = [];

function assert(condition, label) {
  if (condition) {
    passed += 1;
    console.log(`  ok ${passed + failed} - ${label}`);
  } else {
    failed += 1;
    failures.push(label);
    console.log(`  NOT OK ${passed + failed} - ${label}`);
  }
}

function assertEqual(actual, expected, label) {
  assert(actual === expected, `${label} (expected ${expected}, got ${actual})`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(base, child) {
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) throw new Error('server exited during startup');
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch (_) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server did not become healthy in time');
}

async function main() {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v4-'));
  const dbFile = path.join(tmpDir, 'db.json');

  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      CAPTUREMOMENTS_DB: dbFile,
      JWT_SECRET: 'test-secret-not-for-production-0123456789',
      AUTH_RATE_LIMIT: '10',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  const api = async (method, urlPath, { token, body, headers = {} } = {}) => {
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (_) { /* static/html */ }
    return { status: res.status, json, text, headers: res.headers };
  };

  try {
    await waitForHealth(base, child);
    console.log(`CaptureMoments Final API tests against ${base}\n`);

    // --- Health & meta ---------------------------------------------------
    console.log('Health and meta');
    const health = await api('GET', '/api/health');
    assertEqual(health.status, 200, 'health returns 200');
    assert(health.json.ok === true, 'health ok flag is true');
    assertEqual(health.json.service, 'CaptureMoments', 'health names the service');
    assertEqual(health.json.version, '1.0.0-final', 'health reports version 1.0.0-final');
    assert(typeof health.json.time === 'string', 'health includes a timestamp');
    assert(health.headers.get('x-content-type-options') === 'nosniff',
      'security header X-Content-Type-Options present');
    const csp = health.headers.get('content-security-policy') || '';
    assert(csp.includes("default-src 'self'"), 'Content-Security-Policy header present');
    assert(csp.includes("object-src 'none'"), 'CSP blocks plugins (object-src none)');
    assert(csp.includes('https://images.unsplash.com') && csp.includes('https://picsum.photos'),
      'CSP allows the image hosts the frontend actually uses');
    assert(!/script-src[^;]*unsafe-inline/.test(csp),
      'CSP script-src has no unsafe-inline');
    assertEqual(health.headers.get('x-frame-options'), 'DENY', 'X-Frame-Options DENY');
    assertEqual(health.headers.get('referrer-policy'),
      'strict-origin-when-cross-origin', 'Referrer-Policy present');

    const meta = await api('GET', '/api/meta');
    assertEqual(meta.json.cities.length, 9, 'meta lists 9 cities');
    assertEqual(meta.json.events.length, 10, 'meta lists 10 events');
    assert(meta.json.cities.every((c) => typeof c.name === 'string'
      && typeof c.count === 'number'), 'meta cities carry name and count');
    assertEqual(meta.json.cities.reduce((s, c) => s + c.count, 0), 12,
      'city counts sum to 12 photographers');
    assertEqual(meta.json.stats.photographers, 12, 'meta stats: 12 photographers');
    assert(meta.json.stats.avgRating > 4.6 && meta.json.stats.avgRating < 5,
      'meta stats: sane average rating');
    assert(meta.json.stats.bookingsCompleted > 2000,
      'meta stats: lifetime bookings completed is substantial');

    // Seed catalogue invariants (direct, no HTTP): realistic and consistent.
    const seed = require('../seed');
    assertEqual(seed.PHOTOGRAPHERS.length, 12, 'seed: 12 photographers');
    assertEqual(new Set(seed.PHOTOGRAPHERS.map((x) => x.id)).size, 12,
      'seed: photographer ids are unique');
    assert(seed.PHOTOGRAPHERS.every((x) => x.packages.length === 3
      && x.packages[0].pricePerDay === x.pricePerDay
      && x.packages[1].pricePerDay > x.packages[0].pricePerDay
      && x.packages[2].pricePerDay > x.packages[1].pricePerDay),
    'seed: Basic price is the card price and tiers ascend');
    assert(seed.PHOTOGRAPHERS.every((x) => Object.values(x.ratingDistribution)
      .reduce((s, n) => s + n, 0) === x.reviewsCount),
    'seed: rating distributions sum to reviewsCount');
    assert(seed.PHOTOGRAPHERS.every((x) => x.specialties
      .every((s) => seed.EVENTS.includes(s))),
    'seed: every specialty is a real event type');
    const istToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    assert(seed.PHOTOGRAPHERS.every((x) => x.bookedDates.every((d) => d > istToday)),
      'seed: pre-booked dates are all in the future');
    assertEqual(seed.SEED_REVIEWS.length, 36, 'seed: 36 written seed reviews');

    // --- Photographer listing ---------------------------------------------
    console.log('Photographer listing and filters');
    const all = await api('GET', '/api/photographers');
    assertEqual(all.json.total, 12, 'listing returns all 12 photographers');
    const first = all.json.photographers[0];
    for (const field of ['id', 'name', 'city', 'state', 'rating', 'reviewsCount',
      'pricePerDay', 'image', 'specialties', 'verified', 'responseTime', 'bookedDates']) {
      assert(field in first, `summary includes ${field}`);
    }
    assert(all.json.photographers[0].rating >= all.json.photographers[11].rating,
      'default sort is rating descending');
    const rated = all.json.photographers;
    assert(rated.every((p, i) => i === 0 || rated[i - 1].rating > p.rating
      || (rated[i - 1].rating === p.rating
        && rated[i - 1].reviewsCount >= p.reviewsCount)),
    'rating ties break by reviewsCount descending');

    const hyd = await api('GET', '/api/photographers?city=Hyderabad');
    assertEqual(hyd.json.total, 2, 'city filter: 2 photographers in Hyderabad');
    assert(hyd.json.photographers.every((p) => p.city === 'Hyderabad'),
      'city filter only returns that city');

    const weddings = await api('GET', '/api/photographers?event=Wedding');
    assert(weddings.json.total >= 8, 'event filter: most photographers shoot weddings');
    assert(weddings.json.photographers.every((p) => p.specialties.includes('Wedding')),
      'event filter respects specialties');

    const search = await api('GET', '/api/photographers?q=ananya');
    assertEqual(search.json.total, 1, 'text search finds Ananya');
    assertEqual(search.json.photographers[0].city, 'Tirupati',
      'Ananya is the Tirupati photographer');

    const budget = await api('GET', '/api/photographers?maxBudget=25000');
    assert(budget.json.photographers.every((p) => p.pricePerDay <= 25000),
      'maxBudget filter caps pricePerDay');
    assert(budget.json.total >= 3, 'budget filter still finds affordable options');

    const priceAsc = await api('GET', '/api/photographers?sort=priceAsc');
    assert(priceAsc.json.photographers[0].pricePerDay
      <= priceAsc.json.photographers[11].pricePerDay, 'sort=priceAsc works');
    assertEqual(priceAsc.json.photographers[0].pricePerDay, 7000,
      'cheapest photographer is ₹7,000/day');
    const priceDesc = await api('GET', '/api/photographers?sort=priceDesc');
    assertEqual(priceDesc.json.photographers[0].pricePerDay, 22000,
      'sort=priceDesc puts ₹22,000/day first');
    const byReviews = await api('GET', '/api/photographers?sort=reviews');
    assert(byReviews.json.photographers[0].reviewsCount
      >= byReviews.json.photographers[11].reviewsCount, 'sort=reviews works');

    const favs = await api('GET', '/api/photographers?favOnly=ph8,ph1');
    assertEqual(favs.json.total, 2, 'favOnly returns exactly the favourite ids');
    const badCity = await api('GET', '/api/photographers?city=Atlantis');
    assertEqual(badCity.status, 400, 'unknown city is a 400');
    assert(typeof badCity.json.error === 'string', 'errors carry {error} message');

    // --- Photographer detail ------------------------------------------------
    console.log('Photographer detail');
    const detail = await api('GET', '/api/photographers/ph8');
    const ph = detail.json.photographer;
    assertEqual(ph.name, 'Ananya Rao', 'detail returns the right photographer');
    assert(ph.bio.length > 120, 'detail includes a substantial bio');
    assert(Array.isArray(ph.languages) && ph.languages.includes('Telugu'),
      'detail includes languages');
    assert(Array.isArray(ph.equipment) && ph.equipment.length >= 3,
      'detail includes equipment list');
    assertEqual(ph.packages.length, 3, 'detail includes 3 packages');
    assertEqual(ph.packages.map((p) => p.tier).join(','), 'Basic,Standard,Premium',
      'packages are Basic/Standard/Premium');
    assert(ph.packages.every((p) => p.pricePerDay > 0 && p.hours > 0
      && p.editedPhotos > 0 && p.deliveryDays > 0 && p.features.length >= 4),
    'every package has price, hours, edited photos, delivery days, features');
    assert(ph.portfolio.length >= 6, 'portfolio has at least 6 frames');
    assert(ph.portfolio.every((f) => f.url.includes('images.unsplash.com')
      && f.caption && f.event && f.city), 'portfolio frames carry url/caption/event/city');
    assert(ph.reviews.length >= 3, 'detail includes seed reviews');
    assert(ph.reviews.every((r) => r.authorName && r.rating >= 1 && r.rating <= 5
      && r.comment && r.eventType && r.createdAt), 'seed reviews are fully formed');
    const distSum = Object.values(ph.ratingDistribution).reduce((s, n) => s + n, 0);
    assertEqual(distSum, ph.reviewsCount, 'rating distribution sums to reviewsCount');
    assert(ph.reviewsCount >= ph.reviews.length,
      'verified ratings count covers written reviews shown (honest labelling)');
    assert(ph.state !== ph.city, 'city is never duplicated as its own state (no "Goa, Goa")');
    assert(Array.isArray(ph.bookedDates) && ph.bookedDates.length >= 3,
      'detail includes pre-booked availability dates');
    const missing = await api('GET', '/api/photographers/ph999');
    assertEqual(missing.status, 404, 'unknown photographer is a 404');

    // --- Auth ---------------------------------------------------------------
    console.log('Authentication');
    const weak = await api('POST', '/api/auth/register',
      { body: { name: 'Test User', email: 'weak@example.com', password: '123' } });
    assertEqual(weak.status, 400, 'short password rejected with 400');
    const badEmail = await api('POST', '/api/auth/register',
      { body: { name: 'Test User', email: 'not-an-email', password: 'secret1' } });
    assertEqual(badEmail.status, 400, 'invalid email rejected with 400');

    const adminReg = await api('POST', '/api/auth/register',
      { body: { name: 'Abhinav Admin', email: 'admin@example.com', password: 'adminpass1' } });
    assertEqual(adminReg.status, 201, 'first registration succeeds (201)');
    assertEqual(adminReg.json.user.role, 'ADMIN', 'first registered user becomes ADMIN');
    assert(typeof adminReg.json.token === 'string' && adminReg.json.token.includes('.'),
      'registration returns a signed token');
    const adminToken = adminReg.json.token;

    const custReg = await api('POST', '/api/auth/register',
      { body: { name: 'Priya Customer', email: 'priya@example.com', password: 'priyapass1' } });
    assertEqual(custReg.json.user.role, 'CUSTOMER', 'second user is a CUSTOMER');
    const custToken = custReg.json.token;

    const duplicate = await api('POST', '/api/auth/register',
      { body: { name: 'Copy Cat', email: 'priya@example.com', password: 'whatever1' } });
    assertEqual(duplicate.status, 409, 'duplicate email is a 409');

    const wrongLogin = await api('POST', '/api/auth/login',
      { body: { email: 'priya@example.com', password: 'wrongpass' } });
    assertEqual(wrongLogin.status, 401, 'wrong password is a 401');
    const login = await api('POST', '/api/auth/login',
      { body: { email: 'priya@example.com', password: 'priyapass1' } });
    assertEqual(login.status, 200, 'correct login succeeds');
    assert(login.json.token, 'login returns a token');

    const me = await api('GET', '/api/auth/me', { token: custToken });
    assertEqual(me.json.user.email, 'priya@example.com', '/api/auth/me returns the user');
    const meAnon = await api('GET', '/api/auth/me');
    assertEqual(meAnon.status, 401, '/api/auth/me without token is a 401');
    const meForged = await api('GET', '/api/auth/me', { token: 'aaaa.bbbb' });
    assertEqual(meForged.status, 401, 'forged token is rejected with 401');
    const forgeToken = (payload) => {
      const bodyPart = Buffer.from(JSON.stringify(payload)).toString('base64url');
      const sig = crypto.createHmac('sha256', 'test-secret-not-for-production-0123456789')
        .update(bodyPart).digest('base64url');
      return `${bodyPart}.${sig}`;
    };
    const custId = me.json.user.id;
    const expired = await api('GET', '/api/auth/me', {
      token: forgeToken({ sub: custId, role: 'CUSTOMER', exp: Date.now() - 1000 }),
    });
    assertEqual(expired.status, 401, 'expired token is rejected with 401');
    const roleTamper = await api('GET', '/api/admin/stats', {
      token: forgeToken({ sub: custId, role: 'ADMIN', exp: Date.now() + 60000 }),
    });
    assertEqual(roleTamper.status, 403,
      'role is read from the database, not trusted from the token');
    const extraPart = await api('GET', '/api/auth/me', { token: `${custToken}.extra` });
    assertEqual(extraPart.status, 401, 'token with an extra segment is rejected');

    // --- Booking rules --------------------------------------------------------
    console.log('Booking lifecycle and money rules');
    const anonBooking = await api('POST', '/api/bookings', {
      body: {
        photographerId: 'ph8', packageTier: 'Standard', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2027-06-15', days: 2,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(anonBooking.status, 401, 'booking without sign-in is a 401');

    const badMobile = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Standard', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2027-06-15', days: 2,
        name: 'Priya Customer', mobile: '12345',
      },
    });
    assertEqual(badMobile.status, 400, 'invalid mobile number is a 400');

    const pastDate = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2020-01-01', days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(pastDate.status, 400, 'past event date is a 400');

    const todayStr = new Date().toISOString().slice(0, 10);
    const sameDay = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: todayStr, days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(sameDay.status, 400, 'same-day booking is a 400 (minimum lead time)');
    assert(/tomorrow or later/.test(sameDay.json.error || ''),
      'same-day error explains the lead-time rule');

    const noMobile = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2027-06-15', days: 1, name: 'Priya Customer',
      },
    });
    assertEqual(noMobile.status, 400, 'booking without a mobile number is a 400');
    const tooFar = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2035-06-15', days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(tooFar.status, 400, 'booking years beyond the horizon is a 400');

    const bookingRes = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Standard', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2027-06-15', days: 2,
        venue: 'Sri Convention Hall, Tirupati', notes: 'Muhurtham at 9:40 am',
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(bookingRes.status, 201, 'booking created (201)');
    const booking = bookingRes.json.booking;
    assert(/^CM-2026-\d+$/.test(booking.id), 'booking id matches CM-2026-XXXX');
    assertEqual(booking.status, 'WAITING_LIST', 'new booking is on the waiting list');
    assertEqual(booking.advanceDueNow, 0, '₹0 due while on the waiting list');
    assertEqual(booking.totalPrice, booking.packagePricePerDay * 2,
      'total price = package price × days');
    assertEqual(booking.advanceAmount, Math.round(booking.totalPrice * 0.2),
      'advance is exactly 20% of total');
    assertEqual(booking.advanceAmount + booking.balanceAmount, booking.totalPrice,
      'advance + balance = total');
    assertEqual(booking.photographerName, 'Ananya Rao',
      'booking carries photographer name');
    assert(Array.isArray(booking.timeline) && booking.timeline.length === 1
      && booking.timeline[0].status === 'WAITING_LIST',
    'booking starts with a WAITING_LIST timeline entry');

    const clash = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Engagement',
        city: 'Tirupati', startDate: '2027-06-16', days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(clash.status, 409, 'overlapping booking for same photographer is a 409');

    const seedClashDate = ph.bookedDates[0];
    const seedClash = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: seedClashDate, days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(seedClash.status, 409, 'booking a pre-booked seed date is a 409');

    const mine = await api('GET', '/api/bookings', { token: custToken });
    assertEqual(mine.json.bookings.length, 1, 'customer sees exactly their booking');
    assertEqual(mine.json.bookings[0].id, booking.id, 'listed booking is the created one');

    const found = await api('GET', `/api/bookings/search?id=${booking.id}`,
      { token: custToken });
    assertEqual(found.status, 200, 'booking search finds own booking');
    const notFound = await api('GET', '/api/bookings/search?id=CM-2026-9999',
      { token: custToken });
    assertEqual(notFound.status, 404, 'booking search 404s for unknown id');
    const foundLower = await api('GET',
      `/api/bookings/search?id=${booking.id.toLowerCase()}`, { token: custToken });
    assertEqual(foundLower.status, 200, 'booking search is case-insensitive');
    const searchNoId = await api('GET', '/api/bookings/search', { token: custToken });
    assertEqual(searchNoId.status, 400, 'booking search without id is a 400');
    const searchAnon = await api('GET', `/api/bookings/search?id=${booking.id}`);
    assertEqual(searchAnon.status, 401, 'booking search requires sign-in');
    const searchAdmin = await api('GET', `/api/bookings/search?id=${booking.id}`,
      { token: adminToken });
    assertEqual(searchAdmin.status, 200, 'admin can search any booking by id');

    const otherReg = await api('POST', '/api/auth/register',
      { body: { name: 'Other Person', email: 'other@example.com', password: 'otherpass1' } });
    const otherToken = otherReg.json.token;
    const snooping = await api('GET', `/api/bookings/search?id=${booking.id}`,
      { token: otherToken });
    assertEqual(snooping.status, 404, "another customer cannot see someone else's booking");

    // --- Review gate (before confirmation) -----------------------------------
    console.log('Review eligibility');
    const earlyReview = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken,
      body: { rating: 5, eventType: 'Wedding', comment: 'Too early to say!' },
    });
    assertEqual(earlyReview.status, 403,
      'review before confirmation is forbidden (403)');

    // --- Admin ---------------------------------------------------------------
    console.log('Admin dashboard and assignment');
    const custStats = await api('GET', '/api/admin/stats', { token: custToken });
    assertEqual(custStats.status, 403, 'customer hitting admin stats gets 403');
    const anonStats = await api('GET', '/api/admin/stats');
    assertEqual(anonStats.status, 401, 'anonymous hitting admin stats gets 401');

    const statsBefore = await api('GET', '/api/admin/stats', { token: adminToken });
    assertEqual(statsBefore.json.waiting, 1, 'admin stats: 1 waiting');
    assertEqual(statsBefore.json.confirmed, 0, 'admin stats: 0 confirmed yet');
    assertEqual(statsBefore.json.revenue, 0, 'admin stats: no revenue before confirmation');
    assert(statsBefore.json.bookingsByStatus.WAITING_LIST === 1,
      'admin stats: bookingsByStatus is populated');
    assert(statsBefore.json.bookingsByCity.Tirupati === 1,
      'admin stats: bookingsByCity counts Tirupati');
    assert(Array.isArray(statsBefore.json.recentBookings)
      && statsBefore.json.recentBookings.length === 1,
    'admin stats: recentBookings includes the new booking');

    const adminBookings = await api('GET', '/api/admin/bookings', { token: adminToken });
    assertEqual(adminBookings.json.bookings.length, 1, 'admin sees all bookings');

    // Invented photographer names must be rejected, booking untouched.
    const inventedAssign = await api('POST',
      `/api/admin/bookings/${booking.id}/assign`, {
        token: adminToken,
        body: { assignedPhotographer: 'Nobody Here' },
      });
    assertEqual(inventedAssign.status, 400,
      'assigning an invented photographer is rejected (400)');
    const stillWaiting = await api('GET', '/api/admin/bookings',
      { token: adminToken });
    assertEqual(stillWaiting.json.bookings[0].status, 'WAITING_LIST',
      'booking stays WAITING_LIST after invented-name assign attempt');

    const assign = await api('POST', `/api/admin/bookings/${booking.id}/assign`, {
      token: adminToken,
      body: { assignedPhotographer: 'Ananya Rao' },
    });
    assertEqual(assign.status, 200, 'admin assignment succeeds');
    assertEqual(assign.json.booking.status, 'CONFIRMED',
      'assignment moves booking to CONFIRMED');
    assertEqual(assign.json.booking.advanceDueNow, assign.json.booking.advanceAmount,
      '20% advance becomes due after assignment');
    assertEqual(assign.json.booking.assignedPhotographer, 'Ananya Rao',
      'assigned photographer is recorded');
    assert(assign.json.booking.timeline.some((t) => t.status === 'CONFIRMED'),
      'timeline records the confirmation');

    const notifications = await api('GET', '/api/admin/notifications',
      { token: adminToken });
    assert(notifications.json.notifications.length >= 2,
      'notification log has creation + confirmation entries');
    assert(notifications.json.notifications.every(
      (n) => n.id && n.type && n.message && n.channel === 'SNS (simulated)' && n.createdAt,
    ), 'notifications carry id/type/message/channel/createdAt');
    assert(notifications.json.notifications.some((n) => n.type === 'BOOKING_CONFIRMED'),
      'a BOOKING_CONFIRMED notification was recorded');

    // Re-assigning a CONFIRMED booking is blocked, no duplicates.
    const reassign = await api('POST',
      `/api/admin/bookings/${booking.id}/assign`, {
        token: adminToken,
        body: { assignedPhotographer: 'Ananya Rao' },
      });
    assertEqual(reassign.status, 409,
      're-assigning a CONFIRMED booking is a 409');
    const afterReassign = await api('GET', '/api/admin/bookings',
      { token: adminToken });
    assertEqual(
      afterReassign.json.bookings[0].timeline
        .filter((t) => t.status === 'CONFIRMED').length,
      1, 'no duplicate CONFIRMED timeline entry after re-assign attempt');
    const notificationsAfter = await api('GET', '/api/admin/notifications',
      { token: adminToken });
    assertEqual(
      notificationsAfter.json.notifications
        .filter((n) => n.type === 'BOOKING_CONFIRMED').length,
      1, 'no duplicate BOOKING_CONFIRMED notification after re-assign');

    const statsAfter = await api('GET', '/api/admin/stats', { token: adminToken });
    assertEqual(statsAfter.json.confirmed, 1, 'admin stats: 1 confirmed after assignment');
    assertEqual(statsAfter.json.revenue, booking.totalPrice,
      'admin stats: revenue equals confirmed booking total');
    assertEqual(statsAfter.json.advanceDue, booking.advanceAmount,
      'admin stats: advanceDue equals the 20% advance');
    assert(statsAfter.json.revenueByMonth['2027-06'] === booking.totalPrice,
      'admin stats: revenueByMonth buckets by event month');
    assertEqual(statsAfter.json.bookingsByEvent.Wedding, 1,
      'admin stats: bookingsByEvent chart data present');
    assertEqual(statsAfter.json.revenueByCity.Tirupati, booking.totalPrice,
      'admin stats: revenueByCity chart data present');
    assertEqual(statsAfter.json.totalUsers, 3, 'admin stats: totalUsers counts accounts');

    // --- Review after confirmation ---------------------------------------------
    const review = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken,
      body: {
        rating: 5, eventType: 'Wedding',
        comment: 'Calm, punctual and the photos are beautiful. Highly recommended!',
      },
    });
    assertEqual(review.status, 201, 'review after confirmation is accepted (201)');
    assertEqual(review.json.review.bookingId, booking.id,
      'review is tied to the confirmed booking');
    assert(review.json.review.verifiedBooking === true,
      'review is marked as a verified booking');

    const dupeReview = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken,
      body: { rating: 4, eventType: 'Wedding', comment: 'Second review attempt' },
    });
    assertEqual(dupeReview.status, 409, 'duplicate review for same booking is a 409');

    const detailAfter = await api('GET', '/api/photographers/ph8');
    assertEqual(detailAfter.json.photographer.reviewsCount, ph.reviewsCount + 1,
      'reviewsCount grows after a new review');
    assert(detailAfter.json.photographer.reviews[0].comment.includes('Calm, punctual'),
      'new review appears first on the profile');
    assert(detailAfter.json.photographer.bookedDates.includes('2027-06-15')
      && detailAfter.json.photographer.bookedDates.includes('2027-06-16'),
    'booked dates now include both days of the booking');

    // --- Cancellation rules -----------------------------------------------------
    console.log('Cancellation rules');
    const second = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph11', packageTier: 'Basic', eventType: 'Baby Shower',
        city: 'Hyderabad', startDate: '2027-07-10', days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(second.status, 201, 'second booking created for cancellation test');
    const secondId = second.json.booking.id;

    const strangerCancel = await api('POST', `/api/bookings/${secondId}/cancel`, {
      token: otherToken, body: { photographerInformed: true },
    });
    assertEqual(strangerCancel.status, 404,
      "another customer cancelling gets 404 (existence not leaked)");
    const uninformed = await api('POST', `/api/bookings/${secondId}/cancel`, {
      token: custToken,
      body: { photographerInformed: false, reason: 'Plans changed' },
    });
    assertEqual(uninformed.status, 400,
      'cancelling without informing the photographer is a 400');

    const cancelled = await api('POST', `/api/bookings/${secondId}/cancel`, {
      token: custToken,
      body: { photographerInformed: true, reason: 'Function postponed by family' },
    });
    assertEqual(cancelled.status, 200, 'informed cancellation succeeds');
    assertEqual(cancelled.json.booking.status, 'CANCELLED', 'booking is CANCELLED');
    assert(cancelled.json.booking.photographerInformed === true,
      'photographerInformed flag is recorded');

    const recancel = await api('POST', `/api/bookings/${secondId}/cancel`, {
      token: custToken,
      body: { photographerInformed: true },
    });
    assertEqual(recancel.status, 409, 'cancelling twice is a 409');

    const rebook = await api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId: 'ph11', packageTier: 'Basic', eventType: 'Baby Shower',
        city: 'Hyderabad', startDate: '2027-07-10', days: 1,
        name: 'Priya Customer', mobile: '9876543210',
      },
    });
    assertEqual(rebook.status, 201, 'cancelled dates are released and can be rebooked');

    const assignCancelled = await api('POST',
      `/api/admin/bookings/${secondId}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph11' } });
    assertEqual(assignCancelled.status, 409,
      'assigning a CANCELLED booking is a 409');

    console.log('Assignment conflicts, completion and lead time');
    const mkBooking = (photographerId, city, startDate) => api('POST', '/api/bookings', {
      token: custToken,
      body: {
        photographerId, packageTier: 'Basic', eventType: 'Portrait', city,
        startDate, days: 1, name: 'Priya Customer', mobile: '9876543210',
      },
    });
    const clashA = await mkBooking('ph12', 'Bengaluru', '2027-08-20');
    const clashB = await mkBooking('ph11', 'Hyderabad', '2027-08-20');
    assertEqual(clashA.status, 201, 'conflict-test booking A created');
    assertEqual(clashB.status, 201, 'conflict-test booking B created (different photographer)');
    const busyAssign = await api('POST',
      `/api/admin/bookings/${clashA.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'Arjun Nair' } });
    assertEqual(busyAssign.status, 409,
      'assigning a photographer who is busy that day is a 409');
    const assignById = await api('POST',
      `/api/admin/bookings/${clashA.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph12' } });
    assertEqual(assignById.status, 200, 'assignment by photographer id works');
    assertEqual(assignById.json.booking.assignedPhotographerId, 'ph12',
      'assigned photographer id is recorded');
    const completed = await api('POST',
      `/api/admin/bookings/${clashA.json.booking.id}/complete`,
      { token: adminToken, body: {} });
    assertEqual(completed.status, 200, 'admin can mark a confirmed booking completed');
    assertEqual(completed.json.booking.status, 'COMPLETED', 'booking is COMPLETED');
    assertEqual(completed.json.booking.advanceDueNow, 0,
      'nothing is advance-due after completion');
    const reassignCompleted = await api('POST',
      `/api/admin/bookings/${clashA.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph12' } });
    assertEqual(reassignCompleted.status, 409,
      're-assigning a COMPLETED booking is a 409');
    const cancelCompleted = await api('POST',
      `/api/bookings/${clashA.json.booking.id}/cancel`,
      { token: custToken, body: { photographerInformed: true } });
    assertEqual(cancelCompleted.status, 409,
      'cancelling a COMPLETED booking is a 409');
    const completedReview = await api('POST', '/api/photographers/ph12/reviews', {
      token: custToken,
      body: { rating: 5, comment: 'Great fest coverage, very quick delivery.' },
    });
    assertEqual(completedReview.status, 201,
      'review after completion is accepted');
    assertEqual(completedReview.json.review.eventType, 'Portrait',
      'review event type comes from the verified booking');

    const tomorrowIst = new Date(`${istToday}T00:00:00.000Z`);
    tomorrowIst.setUTCDate(tomorrowIst.getUTCDate() + 1);
    const tomorrowStr = tomorrowIst.toISOString().slice(0, 10);
    const tomorrowBooking = await mkBooking('ph10', 'Bengaluru', tomorrowStr);
    assertEqual(tomorrowBooking.status, 201,
      'booking for tomorrow (IST) satisfies the lead-time rule');
    assertEqual(tomorrowBooking.json.booking.advanceDueNow, 0,
      'tomorrow booking still pays ₹0 while waiting');

    // --- Extended QA (V4.1 phase 2): auth boundaries & token tampering -----
    console.log('Extended QA: auth boundaries and token tampering');
    const shortName = await api('POST', '/api/auth/register',
      { body: { name: 'A', email: 'shortname@example.com', password: 'longenough1' } });
    assertEqual(shortName.status, 400, 'one-character name is a 400');
    const paddedShortName = await api('POST', '/api/auth/register',
      { body: { name: '  A  ', email: 'padded@example.com', password: 'longenough1' } });
    assertEqual(paddedShortName.status, 400, 'name is trimmed before the length check');
    const longPassword = await api('POST', '/api/auth/register',
      { body: { name: 'Long Password', email: 'longpw@example.com', password: 'x'.repeat(129) } });
    assertEqual(longPassword.status, 400, 'password over 128 characters is a 400');
    const sevenChar = await api('POST', '/api/auth/register',
      { body: { name: 'Seven Char', email: 'sevenchar@example.com', password: 'abc1234' } });
    assertEqual(sevenChar.status, 400, 'password of 7 characters is below the minimum (400)');
    const sixChar = await api('POST', '/api/auth/register',
      { body: { name: 'Eight Char', email: 'sixchar@example.com', password: 'abc12345' } });
    assertEqual(sixChar.status, 201, 'password of exactly 8 characters is accepted');
    assert(!('passwordHash' in sixChar.json.user),
      'register response never exposes the password hash');
    const roleInjection = await api('POST', '/api/auth/register',
      { body: { name: 'Role Injector', email: 'injector@example.com', password: 'injectpass1', role: 'ADMIN', id: 'u-fake' } });
    assertEqual(roleInjection.json.user.role, 'CUSTOMER',
      'registering with role:ADMIN in the body still creates a CUSTOMER');
    assert(roleInjection.json.user.id !== 'u-fake',
      'registering with a supplied id does not adopt it');
    const duplicateUpper = await api('POST', '/api/auth/register',
      { body: { name: 'Copy Upper', email: 'PRIYA@EXAMPLE.COM', password: 'whatever1' } });
    assertEqual(duplicateUpper.status, 409, 'duplicate email check is case-insensitive');
    const loginUpper = await api('POST', '/api/auth/login',
      { body: { email: 'Priya@Example.com', password: 'priyapass1' } });
    assertEqual(loginUpper.status, 200, 'login email is case-insensitive');
    const loginNoPassword = await api('POST', '/api/auth/login',
      { body: { email: 'priya@example.com' } });
    assertEqual(loginNoPassword.status, 400, 'login without a password is a 400');
    const unknownLogin = await api('POST', '/api/auth/login',
      { body: { email: 'nobody-here@example.com', password: 'wrongpass' } });
    const wrongAgain = await api('POST', '/api/auth/login',
      { body: { email: 'priya@example.com', password: 'wrongpass' } });
    assertEqual(unknownLogin.status, 401, 'unknown email login is a 401');
    assertEqual(unknownLogin.json.error, wrongAgain.json.error,
      'unknown-email and wrong-password errors are identical (no account oracle)');
    assert(!('passwordHash' in me.json.user), '/api/auth/me never exposes the password hash');

    const [tokenBody, tokenSig] = custToken.split('.');
    const flippedSig = tokenSig.slice(0, -1) + (tokenSig.endsWith('A') ? 'B' : 'A');
    const tamperedSig = await api('GET', '/api/auth/me', { token: `${tokenBody}.${flippedSig}` });
    assertEqual(tamperedSig.status, 401, 'token with a tampered signature is a 401');
    const flippedBody = (tokenBody.startsWith('A') ? 'B' : 'A') + tokenBody.slice(1);
    const tamperedBody = await api('GET', '/api/auth/me', { token: `${flippedBody}.${tokenSig}` });
    assertEqual(tamperedBody.status, 401, 'token with a tampered payload is a 401');
    const emptySig = await api('GET', '/api/auth/me', { token: `${tokenBody}.` });
    assertEqual(emptySig.status, 401, 'token with an empty signature is a 401');
    const emptyBody = await api('GET', '/api/auth/me', { token: `.${tokenSig}` });
    assertEqual(emptyBody.status, 401, 'token with an empty payload is a 401');
    const basicAuth = await api('GET', '/api/auth/me',
      { headers: { Authorization: 'Basic cHJpeWE6cHJpeWFwYXNzMQ==' } });
    assertEqual(basicAuth.status, 401, 'Basic auth header is not accepted as a session');
    const lowerBearer = await api('GET', '/api/auth/me',
      { headers: { Authorization: `bearer ${custToken}` } });
    assertEqual(lowerBearer.status, 200, 'lowercase bearer scheme is accepted');
    const ghostUser = await api('GET', '/api/auth/me', {
      token: forgeToken({ sub: 'u-does-not-exist', role: 'CUSTOMER', exp: Date.now() + 60000 }),
    });
    assertEqual(ghostUser.status, 401, 'validly signed token for a deleted user is a 401');
    const noExpiry = await api('GET', '/api/auth/me', {
      token: forgeToken({ sub: custId, role: 'CUSTOMER' }),
    });
    assertEqual(noExpiry.status, 401, 'token without an expiry claim is a 401');
    const nonJsonBodyPart = Buffer.from('this is not json').toString('base64url');
    const nonJsonSig = crypto
      .createHmac('sha256', 'test-secret-not-for-production-0123456789')
      .update(nonJsonBodyPart).digest('base64url');
    const nonJsonToken = await api('GET', '/api/auth/me',
      { token: `${nonJsonBodyPart}.${nonJsonSig}` });
    assertEqual(nonJsonToken.status, 401, 'signed but non-JSON token payload is a 401');

    // --- Extended QA: search / filter / sort combinations -------------------
    console.log('Extended QA: search, filter and sort combinations');
    assertEqual(meta.json.events.join('|'),
      'Wedding|Engagement|Haldi/Mehendi/Sangeet|Birthday|Baby Shower|Housewarming|Corporate|College Fest|Portrait|Product Shoot',
      'meta events are exactly the locked 10, in order');
    const hydWedding = await api('GET', '/api/photographers?city=Hyderabad&event=Wedding');
    assertEqual(hydWedding.json.total, 2, 'city+event: two Hyderabad wedding photographers');
    assertEqual(hydWedding.json.photographers[0].name, 'Kabir Khan',
      'city+event returns Kabir Khan first');
    const hydWeddingBudget = await api('GET',
      '/api/photographers?city=Tirupati&event=Wedding&maxBudget=7000');
    assertEqual(hydWeddingBudget.json.total, 1, 'maxBudget is inclusive at the exact price');
    const hydWeddingUnder = await api('GET',
      '/api/photographers?city=Tirupati&event=Wedding&maxBudget=6999');
    assertEqual(hydWeddingUnder.json.total, 0, 'maxBudget one rupee under excludes the photographer');
    const cheapestOnly = await api('GET', '/api/photographers?maxBudget=7000');
    assertEqual(cheapestOnly.json.total, 1, 'maxBudget=7000 leaves exactly the cheapest photographer');
    const zeroBudget = await api('GET', '/api/photographers?maxBudget=0');
    assertEqual(zeroBudget.json.total, 0, 'maxBudget=0 is valid and matches nobody');
    const negativeBudget = await api('GET', '/api/photographers?maxBudget=-1');
    assertEqual(negativeBudget.status, 400, 'negative maxBudget is a 400');
    const textBudget = await api('GET', '/api/photographers?maxBudget=abc');
    assertEqual(textBudget.status, 400, 'non-numeric maxBudget is a 400');
    const emptyBudget = await api('GET', '/api/photographers?maxBudget=');
    assertEqual(emptyBudget.json.total, 12, 'empty maxBudget is ignored');
    const multiWord = await api('GET', '/api/photographers?q=ananya%20tirupati');
    assertEqual(multiWord.json.total, 1, 'multi-word search requires every word to match');
    const telugu = await api('GET', '/api/photographers?q=telugu');
    assertEqual(telugu.json.total, 3, 'language search finds the 3 Telugu-speaking photographers');
    const collegeFest = await api('GET', '/api/photographers?q=college%20fest');
    assertEqual(collegeFest.json.total, 2, 'specialty search finds the 2 college-fest photographers');
    const upperQuery = await api('GET', '/api/photographers?q=TIRUPATI');
    assertEqual(upperQuery.json.total, 1, 'text search is case-insensitive');
    const noMatch = await api('GET', '/api/photographers?q=zzzznotfound');
    assertEqual(noMatch.json.total, 0, 'search with no match returns an empty list, not an error');
    const candid = await api('GET', '/api/photographers?q=candid');
    assertEqual(candid.json.total, 0,
      'q=candid matches nobody — style/bio are not indexed (placeholder no longer suggests it)');
    const badEvent = await api('GET', '/api/photographers?event=Reception');
    assertEqual(badEvent.status, 400, 'unknown event filter is a 400');
    const lowerCity = await api('GET', '/api/photographers?city=hyderabad');
    assertEqual(lowerCity.status, 200, 'city filter is case-insensitive');
    assertEqual(lowerCity.json.total, 2, 'lower-case city still finds both Hyderabad photographers');
    const priceAscAlias = await api('GET', '/api/photographers?sort=price_asc');
    assert(priceAscAlias.json.photographers.every((p, i, arr) => i === 0
      || arr[i - 1].pricePerDay <= p.pricePerDay),
    'sort=price_asc alias is fully monotonic ascending');
    const priceDescAlias = await api('GET', '/api/photographers?sort=price_desc');
    assert(priceDescAlias.json.photographers.every((p, i, arr) => i === 0
      || arr[i - 1].pricePerDay >= p.pricePerDay),
    'sort=price_desc alias is fully monotonic descending');
    assert(byReviews.json.photographers.every((p, i, arr) => i === 0
      || arr[i - 1].reviewsCount >= p.reviewsCount),
    'sort=reviews is fully monotonic descending');
    const unknownSort = await api('GET', '/api/photographers?sort=banana');
    assertEqual(unknownSort.status, 400, 'unknown sort is a 400, not a silent fallback');
    const favsTrue = await api('GET', '/api/photographers?favOnly=true&favs=ph1,ph2');
    assertEqual(favsTrue.json.total, 2, 'favOnly=true&favs= form returns the favourites');
    const favsFalse = await api('GET', '/api/photographers?favOnly=false');
    assertEqual(favsFalse.json.total, 12, 'favOnly=false returns everyone');
    const favsUnknown = await api('GET', '/api/photographers?favOnly=ph999');
    assertEqual(favsUnknown.json.total, 0, 'favOnly with an unknown id returns nobody');
    const favsSpaced = await api('GET', '/api/photographers?favOnly=ph1,%20ph2');
    assertEqual(favsSpaced.json.total, 2, 'favOnly tolerates spaces after commas');
    const favsCity = await api('GET', '/api/photographers?favOnly=ph5,ph2&city=Jaipur');
    assertEqual(favsCity.json.total, 1, 'favourites combine with the city filter');
    const detailPh1 = await api('GET', '/api/photographers/ph1');
    assertEqual(detailPh1.json.photographer.packages.map((p) => p.pricePerDay).join(','),
      '22000,37500,57000', 'ph1 package prices are Basic/1.7x/2.6x rounded to ₹500');
    assertEqual(detailPh1.json.photographer.portfolio.length, 8,
      'portfolio carries exactly 8 frames');

    // --- Extended QA: booking validation boundaries -------------------------
    console.log('Extended QA: booking validation boundaries');
    const bookBody = (over = {}) => ({
      photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
      city: 'Tirupati', startDate: '2027-12-20', days: 1,
      name: 'Priya Customer', mobile: '9876543210', ...over,
    });
    for (const badDays of [0, 8, 2.5, -1, 'abc']) {
      const res = await api('POST', '/api/bookings',
        { token: custToken, body: bookBody({ days: badDays }) });
      assertEqual(res.status, 400, `days=${JSON.stringify(badDays)} is a 400`);
    }
    const goldTier = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ packageTier: 'Gold' }) });
    assertEqual(goldTier.status, 400, 'unknown package tier is a 400');
    const lowerEvent = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ eventType: 'wedding' }) });
    assertEqual(lowerEvent.status, 201, 'event type is matched case-insensitively');
    assertEqual(lowerEvent.json.booking.eventType, 'Wedding',
      'event type is stored in its canonical locked-list form');
    const unknownBookingEvent = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ eventType: 'Reception', startDate: '2027-12-21' }) });
    assertEqual(unknownBookingEvent.status, 400, 'unknown booking event type is a 400');
    const badBookingCity = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ city: 'Atlantis' }) });
    assertEqual(badBookingCity.status, 400, 'unknown booking city is a 400');
    const ghostPhotographer = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ photographerId: 'ph999' }) });
    assertEqual(ghostPhotographer.status, 404, 'booking an unknown photographer is a 404');
    const noPhotographer = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ photographerId: undefined }) });
    assertEqual(noPhotographer.status, 404, 'booking without a photographer id is a 404');
    const badDateFormat = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ startDate: '20-12-2027' }) });
    assertEqual(badDateFormat.status, 400, 'non-ISO date format is a 400');
    const fakeDate = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ startDate: '2027-02-30' }) });
    assertEqual(fakeDate.status, 400, 'a non-existent calendar date (30 Feb) is a 400');
    const mobileStarts5 = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ mobile: '5876543210' }) });
    assertEqual(mobileStarts5.status, 400, 'mobile starting with 5 is a 400');
    const mobileShort = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ mobile: '987654321' }) });
    assertEqual(mobileShort.status, 400, '9-digit mobile is a 400');
    const bookingShortName = await api('POST', '/api/bookings',
      { token: custToken, body: bookBody({ name: 'A' }) });
    assertEqual(bookingShortName.status, 400, 'booking name under 2 characters is a 400');

    const horizonDate = (offset) => {
      const d = new Date(`${istToday}T00:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + offset);
      return d.toISOString().slice(0, 10);
    };
    const beyondHorizon = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph3', city: 'Chennai', startDate: horizonDate(731),
      }),
    });
    assertEqual(beyondHorizon.status, 400, 'start date 731 days out is beyond the horizon (400)');
    const atHorizon = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph3', city: 'Chennai', startDate: horizonDate(730),
      }),
    });
    assertEqual(atHorizon.status, 201, 'start date exactly 730 days out is accepted');

    const leapDay = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph5', city: 'Kochi', startDate: '2028-02-29' }),
    });
    assertEqual(leapDay.status, 201, 'leap day 2028-02-29 is a bookable date');
    assertEqual(leapDay.json.booking.endDate, '2028-02-29', 'single-day endDate equals startDate');

    const sevenDays = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph1', packageTier: 'Premium', city: 'Udaipur',
        startDate: '2027-09-01', days: 7,
      }),
    });
    assertEqual(sevenDays.status, 201, 'maximum 7-day booking is accepted');
    assertEqual(sevenDays.json.booking.totalPrice, 57000 * 7,
      '7-day total is Premium price x 7');
    assertEqual(sevenDays.json.booking.advanceAmount, 79800,
      '7-day advance is 20% of the total');
    assertEqual(sevenDays.json.booking.endDate, '2027-09-07',
      '7-day booking endDate spans the full range');

    const tampered = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph7', eventType: 'Birthday', city: 'Goa',
        startDate: '2027-10-05', totalPrice: 1, advanceAmount: 0,
        status: 'CONFIRMED', userId: 'u-fake',
        venue: 'V'.repeat(160), notes: 'N'.repeat(600),
        name: 'Priya\nCustomer', mobile: '+91 98765-43210',
      }),
    });
    assertEqual(tampered.status, 201, 'booking with tampered money fields is still created safely');
    assertEqual(tampered.json.booking.totalPrice, 15000,
      'server recomputes total price; client-sent totalPrice is ignored');
    assertEqual(tampered.json.booking.status, 'WAITING_LIST',
      'client-sent status CONFIRMED is ignored');
    assertEqual(tampered.json.booking.userId, custId,
      'booking owner comes from the token, not a client-sent userId');
    assertEqual(tampered.json.booking.mobile, '9876543210',
      '+91 mobile with spaces/dashes is normalised to 10 digits');
    assertEqual(tampered.json.booking.venue.length, 160, 'venue at exactly 160 characters is accepted');
    assertEqual(tampered.json.booking.notes.length, 600, 'notes at exactly 600 characters are accepted');
    const venueTooLong = await api('POST', '/api/bookings', {
      token: custToken, body: bookBody({ venue: 'V'.repeat(161), startDate: '2027-12-22' }),
    });
    assertEqual(venueTooLong.status, 400, 'venue over 160 characters is rejected, not truncated');
    const notesTooLong = await api('POST', '/api/bookings', {
      token: custToken, body: bookBody({ notes: 'N'.repeat(601), startDate: '2027-12-22' }),
    });
    assertEqual(notesTooLong.status, 400, 'notes over 600 characters are rejected, not truncated');
    assertEqual(tampered.json.booking.name, 'Priya Customer',
      'control characters in the name are stripped to spaces');

    const defaultsBody = bookBody({
      photographerId: 'ph9', eventType: 'Portrait', startDate: '2027-10-12',
    });
    delete defaultsBody.packageTier;
    delete defaultsBody.city;
    const defaults = await api('POST', '/api/bookings',
      { token: custToken, body: defaultsBody });
    assertEqual(defaults.status, 201, 'booking without package/city uses defaults');
    assertEqual(defaults.json.booking.packageTier, 'Basic', 'default package tier is Basic');
    assertEqual(defaults.json.booking.city, 'Mumbai',
      'default city is the photographer\u2019s city');

    const aliasBody = bookBody({
      photographerId: 'ph4', eventType: 'Corporate', city: 'Mumbai',
    });
    delete aliasBody.startDate;
    aliasBody.eventDate = '2027-10-19';
    const alias = await api('POST', '/api/bookings', { token: custToken, body: aliasBody });
    assertEqual(alias.status, 201, 'legacy eventDate alias is accepted');
    assertEqual(alias.json.booking.startDate, '2027-10-19', 'eventDate alias maps to startDate');

    // Adjacent-day boundary + second review for the same photographer.
    const adjacent = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ startDate: '2027-06-17' }),
    });
    assertEqual(adjacent.status, 201,
      'booking the day after an existing range ends does not clash');
    const adjacentId = adjacent.json.booking.id;
    const adjacentAssign = await api('POST',
      `/api/admin/bookings/${adjacentId}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ananya rao' } });
    assertEqual(adjacentAssign.status, 200,
      'assignment by lower-case photographer name works');
    for (const badRating of [0, 6, 4.5]) {
      const res = await api('POST', '/api/photographers/ph8/reviews', {
        token: custToken,
        body: { rating: badRating, comment: 'Rating boundary probe' },
      });
      assertEqual(res.status, 400, `rating=${badRating} is a 400`);
    }
    const shortComment = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken, body: { rating: 5, comment: 'hi' },
    });
    assertEqual(shortComment.status, 400, 'review comment under 3 characters is a 400');
    const badReviewEvent = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken,
      body: { rating: 5, eventType: 'Reception', comment: 'Event boundary probe' },
    });
    assertEqual(badReviewEvent.status, 400, 'review with an unknown event type is a 400');
    const anonReview = await api('POST', '/api/photographers/ph8/reviews', {
      body: { rating: 5, comment: 'Anonymous review attempt' },
    });
    assertEqual(anonReview.status, 401, 'review without sign-in is a 401');
    const ghostReview = await api('POST', '/api/photographers/ph999/reviews', {
      token: custToken, body: { rating: 5, comment: 'Review for nobody' },
    });
    assertEqual(ghostReview.status, 404, 'review for an unknown photographer is a 404');
    const secondReview = await api('POST', '/api/photographers/ph8/reviews', {
      token: custToken,
      body: { rating: 4, comment: 'Second shoot with Ananya, still lovely.' },
    });
    assertEqual(secondReview.status, 201,
      'a second confirmed booking earns a second review');
    assertEqual(secondReview.json.review.bookingId, adjacentId,
      'second review is tied to the second booking');

    // --- Extended QA: state-machine completeness ----------------------------
    console.log('Extended QA: state-machine completeness');
    const assignDefault = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph6', city: 'Hyderabad', startDate: '2027-11-02' }),
    });
    const assignDefaultRes = await api('POST',
      `/api/admin/bookings/${assignDefault.json.booking.id}/assign`,
      { token: adminToken });
    assertEqual(assignDefaultRes.status, 200, 'assign with no body succeeds');
    assertEqual(assignDefaultRes.json.booking.assignedPhotographer, 'Kabir Khan',
      'assign with no photographer defaults to the booked photographer');

    const seedConflictBooking = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph12', eventType: 'Portrait', city: 'Bengaluru',
        startDate: '2027-03-14',
      }),
    });
    assertEqual(seedConflictBooking.status, 201,
      'booking ph12 on a date only ph8 has pre-booked succeeds');
    const seedConflictAssign = await api('POST',
      `/api/admin/bookings/${seedConflictBooking.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph8' } });
    assertEqual(seedConflictAssign.status, 409,
      'assigning a photographer pre-booked that day (seed calendar) is a 409');

    const cancelFlow = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph2', city: 'Jaipur', startDate: '2027-11-09' }),
    });
    const cancelFlowId = cancelFlow.json.booking.id;
    await api('POST', `/api/admin/bookings/${cancelFlowId}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph2' } });
    const stringInformed = await api('POST', `/api/bookings/${cancelFlowId}/cancel`, {
      token: custToken, body: { photographerInformed: 'true' },
    });
    assertEqual(stringInformed.status, 400,
      'photographerInformed must be boolean true, not the string "true"');
    const emptyCancel = await api('POST', `/api/bookings/${cancelFlowId}/cancel`,
      { token: custToken, body: {} });
    assertEqual(emptyCancel.status, 400, 'cancel with an empty body is a 400');
    const reasonTooLong = await api('POST', `/api/bookings/${cancelFlowId}/cancel`, {
      token: custToken,
      body: { photographerInformed: true, reason: 'R'.repeat(301) },
    });
    assertEqual(reasonTooLong.status, 400,
      'cancel reason over 300 characters is rejected, booking untouched');
    const cancelConfirmed = await api('POST', `/api/bookings/${cancelFlowId}/cancel`, {
      token: custToken,
      body: { photographerInformed: true, reason: 'R'.repeat(300) },
    });
    assertEqual(cancelConfirmed.status, 200, 'a CONFIRMED booking can be cancelled when informed');
    assertEqual(cancelConfirmed.json.booking.advanceDueNow, 0,
      'nothing is advance-due after cancelling a confirmed booking');
    assertEqual(cancelConfirmed.json.booking.cancelReason.length, 300,
      'cancel reason at exactly 300 characters is accepted');
    const rebookCancelled = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph2', city: 'Jaipur', startDate: '2027-11-09' }),
    });
    assertEqual(rebookCancelled.status, 201,
      'dates from a cancelled confirmed booking are released');
    const reviewCancelledOnly = await api('POST', '/api/photographers/ph2/reviews', {
      token: custToken,
      body: { rating: 5, comment: 'Review after only a cancelled booking' },
    });
    assertEqual(reviewCancelledOnly.status, 403,
      'cancelled + waiting bookings do not unlock reviews');

    // When the admin assigns a DIFFERENT photographer than the one booked,
    // the assigned photographer must be reviewable. KNOWN GAP (reported to
    // backend stream): the booked photographer is ALSO still reviewable from
    // the same booking, so one booking can yield two reviews.
    const reassignFlow = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph12', eventType: 'Portrait', city: 'Bengaluru',
        startDate: '2027-11-16',
      }),
    });
    await api('POST', `/api/admin/bookings/${reassignFlow.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph11' } });
    const reviewAssigned = await api('POST', '/api/photographers/ph11/reviews', {
      token: custToken,
      body: { rating: 5, comment: 'Review for the photographer who actually shot it' },
    });
    assertEqual(reviewAssigned.status, 201,
      'reviewing the ASSIGNED photographer is allowed');
    const reviewBooked = await api('POST', '/api/photographers/ph12/reviews', {
      token: custToken,
      body: { rating: 5, comment: 'Review lands on the booked, not assigned, photographer' },
    });
    assert(reviewBooked.status === 403 || reviewBooked.status === 409,
      'one booking yields one review: booked-but-not-assigned photographer is not reviewable');

    const adminCancelBooking = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph10', eventType: 'Corporate', city: 'Bengaluru',
        startDate: '2027-11-23',
      }),
    });
    const adminCancel = await api('POST',
      `/api/bookings/${adminCancelBooking.json.booking.id}/cancel`,
      { token: adminToken, body: { photographerInformed: true } });
    assertEqual(adminCancel.status, 200, 'admin can cancel a customer booking when informed');

    const completeWaiting = await api('POST',
      `/api/admin/bookings/${rebookCancelled.json.booking.id}/complete`,
      { token: adminToken, body: {} });
    assertEqual(completeWaiting.status, 409, 'completing a WAITING_LIST booking is a 409');
    const completeCancelled = await api('POST',
      `/api/admin/bookings/${cancelFlowId}/complete`,
      { token: adminToken, body: {} });
    assertEqual(completeCancelled.status, 409, 'completing a CANCELLED booking is a 409');
    const completeTwice = await api('POST',
      `/api/admin/bookings/${clashA.json.booking.id}/complete`,
      { token: adminToken, body: {} });
    assertEqual(completeTwice.status, 409, 'completing an already COMPLETED booking is a 409');
    const completeMissing = await api('POST',
      '/api/admin/bookings/CM-2026-9999/complete', { token: adminToken, body: {} });
    assertEqual(completeMissing.status, 404, 'completing an unknown booking is a 404');
    const assignMissing = await api('POST',
      '/api/admin/bookings/CM-2026-9999/assign',
      { token: adminToken, body: { assignedPhotographer: 'ph8' } });
    assertEqual(assignMissing.status, 404, 'assigning an unknown booking is a 404');
    const cancelMissing = await api('POST', '/api/bookings/CM-2026-9999/cancel',
      { token: custToken, body: { photographerInformed: true } });
    assertEqual(cancelMissing.status, 404, 'cancelling an unknown booking is a 404');
    const custAssign = await api('POST',
      `/api/admin/bookings/${rebookCancelled.json.booking.id}/assign`,
      { token: custToken, body: { assignedPhotographer: 'ph2' } });
    assertEqual(custAssign.status, 403, 'customer assigning a booking gets 403');
    const custComplete = await api('POST',
      `/api/admin/bookings/${rebookCancelled.json.booking.id}/complete`,
      { token: custToken, body: {} });
    assertEqual(custComplete.status, 403, 'customer completing a booking gets 403');
    const custNotifications = await api('GET', '/api/admin/notifications',
      { token: custToken });
    assertEqual(custNotifications.status, 403, 'customer reading notifications gets 403');
    const custAdminBookings = await api('GET', '/api/admin/bookings', { token: custToken });
    assertEqual(custAdminBookings.status, 403, 'customer listing all bookings gets 403');
    const anonAdminBookings = await api('GET', '/api/admin/bookings');
    assertEqual(anonAdminBookings.status, 401, 'anonymous listing all bookings gets 401');

    // --- Extended QA: admin stats correctness (recomputed independently) ----
    console.log('Extended QA: admin stats correctness');
    const statsSnap = await api('GET', '/api/admin/stats', { token: adminToken });
    const deltaBooking = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({
        photographerId: 'ph9', eventType: 'Birthday', city: 'Mumbai',
        startDate: '2027-12-01',
      }),
    });
    await api('POST', `/api/admin/bookings/${deltaBooking.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph9' } });
    const statsDelta = await api('GET', '/api/admin/stats', { token: adminToken });
    assertEqual(statsDelta.json.revenue - statsSnap.json.revenue, 20000,
      'stats revenue increases by exactly the confirmed booking total');
    assertEqual(statsDelta.json.advanceDue - statsSnap.json.advanceDue, 4000,
      'stats advanceDue increases by exactly the 20% advance');
    assertEqual(statsDelta.json.confirmed - statsSnap.json.confirmed, 1,
      'stats confirmed count increases by one');
    assertEqual(statsDelta.json.waiting, statsSnap.json.waiting,
      'stats waiting count is unchanged by a create+assign pair');

    const allAdminBookings = await api('GET', '/api/admin/bookings', { token: adminToken });
    const recomputed = {
      total: allAdminBookings.json.bookings.length,
      revenue: allAdminBookings.json.bookings
        .filter((b) => ['CONFIRMED', 'COMPLETED'].includes(b.status))
        .reduce((s, b) => s + b.totalPrice, 0),
      advanceDue: allAdminBookings.json.bookings
        .filter((b) => b.status === 'CONFIRMED')
        .reduce((s, b) => s + b.advanceAmount, 0),
    };
    assertEqual(statsDelta.json.totalBookings, recomputed.total,
      'stats totalBookings matches the bookings list');
    assertEqual(statsDelta.json.revenue, recomputed.revenue,
      'stats revenue equals sum of confirmed+completed totals');
    assertEqual(statsDelta.json.advanceDue, recomputed.advanceDue,
      'stats advanceDue equals sum of confirmed advances');
    assertEqual(Object.values(statsDelta.json.bookingsByStatus)
      .reduce((s, n) => s + n, 0), recomputed.total,
    'bookingsByStatus sums to totalBookings');
    assertEqual(Object.values(statsDelta.json.bookingsByCity)
      .reduce((s, n) => s + n, 0), recomputed.total,
    'bookingsByCity sums to totalBookings');
    assertEqual(Object.values(statsDelta.json.bookingsByEvent)
      .reduce((s, n) => s + n, 0), recomputed.total,
    'bookingsByEvent sums to totalBookings');
    assertEqual(Object.values(statsDelta.json.revenueByCity)
      .reduce((s, n) => s + n, 0), recomputed.revenue,
    'revenueByCity sums to revenue');
    assertEqual(Object.values(statsDelta.json.revenueByMonth)
      .reduce((s, n) => s + n, 0), recomputed.revenue,
    'revenueByMonth sums to revenue');
    assertEqual(statsDelta.json.waiting, statsDelta.json.bookingsByStatus.WAITING_LIST,
      'stats waiting mirrors bookingsByStatus');
    assertEqual(statsDelta.json.recentBookings.length,
      Math.min(8, recomputed.total), 'recentBookings is capped at 8');
    assert(statsDelta.json.recentBookings.every((b, i, arr) => i === 0
      || arr[i - 1].createdAt >= b.createdAt),
    'recentBookings are newest first');

    const notifNow = await api('GET', '/api/admin/notifications', { token: adminToken });
    assert(notifNow.json.notifications.every((n, i, arr) => i === 0
      || arr[i - 1].createdAt >= n.createdAt),
    'notifications are newest first');
    assert(notifNow.json.notifications.every((n) => [
      'BOOKING_CREATED', 'BOOKING_CONFIRMED', 'BOOKING_COMPLETED', 'BOOKING_CANCELLED', 'BOOKING_RESCHEDULED',
    ].includes(n.type)), 'notification types are only the booking events');

    // --- Extended QA: fresh-customer end-to-end flow -------------------------
    console.log('Extended QA: fresh-customer end-to-end flow');
    const e2eReg = await api('POST', '/api/auth/register',
      { body: { name: 'E2E Fresh', email: 'e2e-fresh@example.com', password: 'e2efreshpass1' } });
    const e2eToken = e2eReg.json.token;
    const e2eBooking = await api('POST', '/api/bookings', {
      token: e2eToken,
      body: {
        photographerId: 'ph11', packageTier: 'Basic', eventType: 'Baby Shower',
        city: 'Hyderabad', startDate: '2027-12-08', days: 1,
        name: 'E2E Fresh', mobile: '9876543210',
      },
    });
    assertEqual(e2eBooking.json.booking.advanceDueNow, 0, 'E2E: ₹0 due on the waiting list');
    const e2eSearch = await api('GET',
      `/api/bookings/search?id=${e2eBooking.json.booking.id.toLowerCase()}`,
      { token: e2eToken });
    assertEqual(e2eSearch.json.booking.status, 'WAITING_LIST',
      'E2E: Booking ID search finds the waiting booking');
    const e2eAssign = await api('POST',
      `/api/admin/bookings/${e2eBooking.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'Arjun Nair' } });
    assertEqual(e2eAssign.json.booking.advanceDueNow, 2000,
      'E2E: 20% of ₹10,000 (₹2,000) due after assignment');
    const e2eReview = await api('POST', '/api/photographers/ph11/reviews', {
      token: e2eToken,
      body: { rating: 5, comment: 'E2E review after confirmation, all smooth.' },
    });
    assertEqual(e2eReview.status, 201, 'E2E: review succeeds after confirmation');
    const e2eSecond = await api('POST', '/api/bookings', {
      token: e2eToken,
      body: {
        photographerId: 'ph11', packageTier: 'Basic', eventType: 'Birthday',
        city: 'Hyderabad', startDate: '2027-12-15', days: 1,
        name: 'E2E Fresh', mobile: '9876543210',
      },
    });
    const e2eCancel = await api('POST',
      `/api/bookings/${e2eSecond.json.booking.id}/cancel`,
      { token: e2eToken, body: { photographerInformed: true } });
    assertEqual(e2eCancel.json.booking.status, 'CANCELLED',
      'E2E: waiting-list booking cancels after informing');
    const e2eMine = await api('GET', '/api/bookings', { token: e2eToken });
    assertEqual(e2eMine.json.bookings.length, 2, 'E2E: customer sees exactly their 2 bookings');

    // --- Extended QA: change-password, reschedule, invoice, blocked dates --
    console.log('Extended QA: change-password, reschedule, invoice, blocked dates');
    const cpWrong = await api('POST', '/api/auth/change-password', {
      token: sixChar.json.token,
      body: { currentPassword: 'not-the-password', newPassword: 'brandnewpass1' },
    });
    assertEqual(cpWrong.status, 401, 'change-password with wrong current password is a 401');
    const cpSame = await api('POST', '/api/auth/change-password', {
      token: sixChar.json.token,
      body: { currentPassword: 'abc12345', newPassword: 'abc12345' },
    });
    assertEqual(cpSame.status, 400, 'new password equal to current is a 400');
    const cpShort = await api('POST', '/api/auth/change-password', {
      token: sixChar.json.token,
      body: { currentPassword: 'abc12345', newPassword: 'short' },
    });
    assertEqual(cpShort.status, 400, 'new password under 8 characters is a 400');
    const cpAnon = await api('POST', '/api/auth/change-password', {
      body: { currentPassword: 'abc12345', newPassword: 'brandnewpass1' },
    });
    assertEqual(cpAnon.status, 401, 'change-password without sign-in is a 401');
    const cpOk = await api('POST', '/api/auth/change-password', {
      token: sixChar.json.token,
      body: { currentPassword: 'abc12345', newPassword: 'brandnewpass1' },
    });
    assertEqual(cpOk.status, 200, 'change-password succeeds with the correct current password');
    assert(cpOk.json.token && cpOk.json.token !== sixChar.json.token,
      'change-password returns a fresh token');
    const meOldToken = await api('GET', '/api/auth/me', { token: sixChar.json.token });
    assertEqual(meOldToken.status, 401, 'pre-change token is revoked after password change');
    const meNewToken = await api('GET', '/api/auth/me', { token: cpOk.json.token });
    assertEqual(meNewToken.status, 200, 'fresh token works after password change');
    const loginOldPassword = await api('POST', '/api/auth/login',
      { body: { email: 'sixchar@example.com', password: 'abc12345' } });
    assertEqual(loginOldPassword.status, 401, 'old password no longer logs in');
    const loginNewPassword = await api('POST', '/api/auth/login',
      { body: { email: 'sixchar@example.com', password: 'brandnewpass1' } });
    assertEqual(loginNewPassword.status, 200, 'new password logs in');

    const reschedWaiting = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: custToken, body: { startDate: '2027-11-10', days: 2 } });
    assertEqual(reschedWaiting.status, 200,
      'waiting-list booking reschedules without photographer-informed');
    assertEqual(reschedWaiting.json.booking.totalPrice, 32000,
      'reschedule reprices from the locked package price (2 days)');
    assertEqual(reschedWaiting.json.booking.advanceDueNow, 0,
      'rescheduled waiting booking still pays ₹0');
    assertEqual(reschedWaiting.json.booking.endDate, '2027-11-11',
      'rescheduled endDate follows the new range');
    const reschedSame = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: custToken, body: { startDate: '2027-11-10', days: 2 } });
    assertEqual(reschedSame.status, 400, 'rescheduling to the same dates is a 400');
    const reschedPast = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: custToken, body: { startDate: '2020-01-01' } });
    assertEqual(reschedPast.status, 400, 'rescheduling into the past is a 400');
    const reschedStranger = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: otherToken, body: { startDate: '2027-11-12' } });
    assertEqual(reschedStranger.status, 404,
      "another customer rescheduling gets 404 (existence not leaked)");
    const reschedCancelled = await api('POST',
      `/api/bookings/${cancelFlowId}/reschedule`,
      { token: custToken, body: { startDate: '2027-11-12' } });
    assertEqual(reschedCancelled.status, 409, 'rescheduling a cancelled booking is a 409');
    await api('POST', `/api/admin/bookings/${rebookCancelled.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph2' } });
    const reschedUninformed = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: custToken, body: { startDate: '2027-11-12', days: 1 } });
    assertEqual(reschedUninformed.status, 400,
      'rescheduling a confirmed booking without informing is a 400');
    const reschedConfirmed = await api('POST',
      `/api/bookings/${rebookCancelled.json.booking.id}/reschedule`,
      { token: custToken, body: { startDate: '2027-11-12', days: 1, photographerInformed: true } });
    assertEqual(reschedConfirmed.status, 200,
      'confirmed booking reschedules after informing the photographer');
    assertEqual(reschedConfirmed.json.booking.advanceDueNow, 3200,
      'advance due follows the repriced total after reschedule');
    assert(reschedConfirmed.json.booking.timeline
      .some((t) => /Rescheduled from/.test(t.note)),
    'timeline records the reschedule');

    const invoice = await api('GET',
      `/api/bookings/${e2eBooking.json.booking.id}/invoice`, { token: e2eToken });
    assertEqual(invoice.status, 200, 'owner can fetch the invoice');
    assertEqual(invoice.json.invoice.invoiceNumber,
      `INV-${e2eBooking.json.booking.id}`, 'invoice number derives from the booking id');
    assertEqual(invoice.json.invoice.paymentStatus, 'ADVANCE_DUE',
      'confirmed invoice states the advance is due');
    assertEqual(invoice.json.invoice.advanceDueNow, 2000,
      'invoice advance due matches the booking');
    assertEqual(invoice.json.invoice.lineItems[0].amount, 10000,
      'invoice line item matches the package total');
    assert(/GST not included/.test(invoice.json.invoice.taxNote),
      'invoice honestly states GST is not included');
    const invoiceStranger = await api('GET',
      `/api/bookings/${e2eBooking.json.booking.id}/invoice`, { token: otherToken });
    assertEqual(invoiceStranger.status, 404, "another customer's invoice is a 404");
    const invoiceAdmin = await api('GET',
      `/api/bookings/${e2eBooking.json.booking.id}/invoice`, { token: adminToken });
    assertEqual(invoiceAdmin.status, 200, 'admin can fetch any invoice');
    const invoiceMissing = await api('GET', '/api/bookings/CM-2026-9999/invoice',
      { token: custToken });
    assertEqual(invoiceMissing.status, 404, 'invoice for an unknown booking is a 404');
    const waitingInvoice = await api('GET',
      `/api/bookings/${seedConflictBooking.json.booking.id}/invoice`,
      { token: custToken });
    assertEqual(waitingInvoice.json.invoice.paymentStatus, 'NO_PAYMENT_DUE_YET',
      'waiting-list invoice states nothing is due yet');
    assertEqual(waitingInvoice.json.invoice.advanceDueNow, 0,
      'waiting-list invoice advance due is ₹0');

    const blockDate = await api('POST', '/api/admin/photographers/ph3/blocked-dates', {
      token: adminToken, body: { date: '2027-12-05', reason: 'Family leave' },
    });
    assertEqual(blockDate.status, 201, 'admin can block a photographer date');
    assertEqual(blockDate.json.added, 1, 'blocking reports one date added');
    const blockAgain = await api('POST', '/api/admin/photographers/ph3/blocked-dates', {
      token: adminToken, body: { date: '2027-12-05', reason: 'Family leave' },
    });
    assertEqual(blockAgain.status, 200, 're-blocking the same date is idempotent (200)');
    assertEqual(blockAgain.json.added, 0, 'idempotent re-block adds nothing');
    const blockedList = await api('GET', '/api/admin/photographers/ph3/blocked-dates',
      { token: adminToken });
    assert(blockedList.json.blockedDates.some((b) => b.date === '2027-12-05'),
      'blocked-dates list contains the blocked date');
    const detailBlocked = await api('GET', '/api/photographers/ph3');
    assert(detailBlocked.json.photographer.bookedDates.includes('2027-12-05'),
      'blocked date appears in the public availability calendar');
    const bookBlocked = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph3', city: 'Chennai', startDate: '2027-12-05' }),
    });
    assertEqual(bookBlocked.status, 409, 'booking a blocked date is a 409');
    const custBlock = await api('POST', '/api/admin/photographers/ph3/blocked-dates', {
      token: custToken, body: { date: '2027-12-06' },
    });
    assertEqual(custBlock.status, 403, 'customer blocking dates gets 403');
    const blockBookedDate = await api('POST', '/api/admin/photographers/ph8/blocked-dates', {
      token: adminToken, body: { date: '2027-06-15' },
    });
    assertEqual(blockBookedDate.status, 409,
      'blocking a date with an existing booking is a 409');
    const blockPast = await api('POST', '/api/admin/photographers/ph3/blocked-dates', {
      token: adminToken, body: { date: '2020-01-01' },
    });
    assertEqual(blockPast.status, 400, 'blocking a past date is a 400');
    const blockGhost = await api('POST', '/api/admin/photographers/ph999/blocked-dates', {
      token: adminToken, body: { date: '2027-12-05' },
    });
    assertEqual(blockGhost.status, 404, 'blocking dates for an unknown photographer is a 404');
    const unblock = await api('DELETE',
      '/api/admin/photographers/ph3/blocked-dates/2027-12-05', { token: adminToken });
    assertEqual(unblock.status, 200, 'admin can unblock a date');
    const unblockAgain = await api('DELETE',
      '/api/admin/photographers/ph3/blocked-dates/2027-12-05', { token: adminToken });
    assertEqual(unblockAgain.status, 404, 'unblocking a non-blocked date is a 404');
    const bookUnblocked = await api('POST', '/api/bookings', {
      token: custToken,
      body: bookBody({ photographerId: 'ph3', city: 'Chennai', startDate: '2027-12-05' }),
    });
    assertEqual(bookUnblocked.status, 201, 'unblocked date is bookable again');

    // --- Extended QA: security headers, static files, traversal -------------
    console.log('Extended QA: security headers and static serving');
    assertEqual(health.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=()', 'Permissions-Policy disables device APIs');
    assertEqual(health.headers.get('cross-origin-opener-policy'), 'same-origin',
      'Cross-Origin-Opener-Policy is same-origin');
    assertEqual(health.headers.get('cross-origin-resource-policy'), 'same-origin',
      'Cross-Origin-Resource-Policy is same-origin');
    assertEqual(health.headers.get('cache-control'), 'no-store',
      'API responses are never cached');
    assert(csp.includes("frame-ancestors 'none'"), 'CSP forbids framing');
    assert(csp.includes("base-uri 'self'"), 'CSP locks the base URI');
    assert(csp.includes("form-action 'self'"), 'CSP locks form actions');
    assert(csp.includes("connect-src 'self'"), 'CSP restricts connections to same origin');
    assert(!health.headers.get('strict-transport-security'),
      'no HSTS header on plain-HTTP localhost');

    const css = await api('GET', '/css/styles.css');
    assertEqual(css.status, 200, 'stylesheet is served');
    assert((css.headers.get('content-type') || '').includes('text/css'),
      'stylesheet has a CSS content type');
    const etag = css.headers.get('etag');
    assert(Boolean(etag), 'static files carry an ETag');
    const notModified = await fetch(`${base}/css/styles.css`,
      { headers: { 'If-None-Match': etag } });
    assertEqual(notModified.status, 304, 'matching If-None-Match returns 304');
    const headHome = await fetch(`${base}/`, { method: 'HEAD' });
    assertEqual(headHome.status, 200, 'HEAD / succeeds');
    assertEqual(await headHome.text(), '', 'HEAD / returns no body');
    const spaRoute = await api('GET', '/photographers/karthikeya');
    assertEqual(spaRoute.status, 200, 'extension-less route falls back to the SPA');
    assert(spaRoute.text.includes('<title>CaptureMoments'),
      'SPA fallback serves index.html');
    const putBookings = await api('PUT', '/api/bookings', { token: custToken, body: {} });
    assertEqual(putBookings.status, 405, 'PUT on /api/bookings is a 405');
    const postHealth = await api('POST', '/api/health', { body: {} });
    assertEqual(postHealth.status, 405, 'POST on /api/health is a 405');
    const deleteStatic = await fetch(`${base}/index.html`, { method: 'DELETE' });
    assertEqual(deleteStatic.status, 405, 'DELETE on a static path is a 405');
    const charsetJson = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ email: 'sixchar@example.com', password: 'brandnewpass1' }),
    });
    assertEqual(charsetJson.status, 200, 'application/json with charset is accepted');
    const arrayBody = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([1, 2, 3]),
    });
    assertEqual(arrayBody.status, 400, 'JSON array body is a 400');
    const emptyBodyLogin = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
    });
    assertEqual(emptyBodyLogin.status, 400, 'empty body on login is a clean 400');

    // Raw requests: fetch/URL would normalise dot segments away before the
    // server ever sees them, so traversal probes go over node:http directly.
    const http = require('node:http');
    const rawGet = (rawPath) => new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, path: rawPath, method: 'GET' },
        (res) => {
          let text = '';
          res.on('data', (d) => { text += d; });
          res.on('end', () => resolve({ status: res.statusCode, text }));
        },
      );
      req.on('error', reject);
      req.end();
    });
    for (const rawPath of [
      '/../server.js', '/%2e%2e/server.js', '/....//server.js',
      '/css/../../server.js', '/data/db.json', '/seed.js',
      '/tests/test.js', '/package.json', '/.git/', '/%2eenv',
    ]) {
      const res = await rawGet(rawPath);
      assert(res.status === 403 || res.status === 404,
        `raw traversal/sensitive path ${rawPath} is refused (${res.status})`);
      assert(!res.text.includes('CaptureMoments Final — backend'),
        `raw path ${rawPath} never leaks server source`);
    }

    // --- Misc contract behaviour --------------------------------------------------
    console.log('Miscellaneous contract behaviour');
    const unknownApi = await api('GET', '/api/does-not-exist');
    assertEqual(unknownApi.status, 404, 'unknown API endpoint is a JSON 404');
    assert(typeof unknownApi.json.error === 'string', 'unknown API error has {error}');
    const wrongMethod = await api('DELETE', '/api/photographers');
    assertEqual(wrongMethod.status, 405, 'wrong method on a known path is a 405');
    const badJson = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    });
    assertEqual(badJson.status, 400, 'malformed JSON body is a 400');
    const missingAsset = await api('GET', '/js/definitely-missing.js');
    assertEqual(missingAsset.status, 404, 'missing static asset is a 404');
    // Dotfiles/sensitive paths 404, never SPA fallback.
    for (const dotPath of ['/.env', '/.git/config', '/css/.hidden', '/.env.local']) {
      const dotRes = await api('GET', dotPath);
      assertEqual(dotRes.status, 404, `dotfile path ${dotPath} is a 404`);
    }
    const backslash = await api('GET', '/css%5c..%5c..%5cserver.js');
    assert(backslash.status === 403 || backslash.status === 404,
      'backslash path traversal is refused');
    const nullByte = await api('GET', '/%00');
    assert(nullByte.status === 400 || nullByte.status === 404,
      'null-byte path is refused cleanly');
    const home = await api('GET', '/');
    assertEqual(home.status, 200, 'home page is served');
    assert((home.headers.get('content-type') || '').includes('text/html'),
      'home page is HTML');
    const appJs = await api('GET', '/js/app.js');
    assertEqual(appJs.status, 200, 'frontend script is served');
    assertEqual(appJs.headers.get('cache-control'), 'no-cache',
      'unfingerprinted JS revalidates instead of serving a stale build');
    const oversized = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(70000) }),
    });
    assertEqual(oversized.status, 400, 'oversized JSON body is a clean 400');
    const wrongType = await fetch(`${base}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: 'email=a@b.com',
    });
    assertEqual(wrongType.status, 415, 'non-JSON content type is a 415');

    console.log('Rate limiting and database hygiene');
    let lastRateStatus = 0;
    for (let i = 0; i < 11; i += 1) {
      // Rotating X-Forwarded-For must not dodge the limit: without
      // TRUST_PROXY the header is ignored.
      const attempt = await api('POST', '/api/auth/login', {
        body: { email: 'rate-limit@example.com', password: 'wrongpass' },
        headers: { 'X-Forwarded-For': `203.0.113.${i}` },
      });
      lastRateStatus = attempt.status;
      if (i < 10) assertEqual(attempt.status, 401, `login attempt ${i + 1} under the limit is a 401`);
    }
    assertEqual(lastRateStatus, 429, 'auth rate limit kicks in (429) despite spoofed X-Forwarded-For');

    const dbText = fs.readFileSync(dbFile, 'utf8');
    const dbJson = JSON.parse(dbText);
    assert(!dbText.includes('priyapass1') && !dbText.includes('adminpass1'),
      'plain passwords are never written to the database');
    assert(dbJson.users.every((u) => /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(u.passwordHash)),
      'stored passwords are scrypt salt:hash values');
    assert(!fs.readdirSync(tmpDir).some((f) => f.endsWith('.tmp')),
      'atomic saves leave no temp files behind');
    assert(dbJson.seq > 1001, 'booking sequence advanced in the database');

    console.log('Corrupt and partial database recovery');
    const spawnWithDb = async (contents) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v4-recovery-'));
      const file = path.join(dir, 'db.json');
      fs.writeFileSync(file, contents);
      const extraPort = await freePort();
      const extra = spawn(process.execPath,
        [path.join(__dirname, '..', 'server.js')], {
          env: {
            ...process.env, PORT: String(extraPort), HOST: '127.0.0.1',
            CAPTUREMOMENTS_DB: file,
            JWT_SECRET: 'test-secret-not-for-production-0123456789',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      const extraBase = `http://127.0.0.1:${extraPort}`;
      await waitForHealth(extraBase, extra);
      return { dir, file, extra, extraBase };
    };
    const stopExtra = async ({ extra, dir }) => {
      extra.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 250));
      if (extra.exitCode === null) extra.kill('SIGKILL');
      fs.rmSync(dir, { recursive: true, force: true });
    };

    const corrupt = await spawnWithDb('{ this is not json');
    try {
      const reg = await fetch(`${corrupt.extraBase}/api/auth/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Recovery Admin', email: 'recovery@example.com', password: 'recoverypass1',
        }),
      });
      const regJson = await reg.json();
      assertEqual(reg.status, 201, 'server recovers from a corrupt database');
      assertEqual(regJson.user.role, 'ADMIN',
        'first account after corrupt-DB reset becomes ADMIN');
      assert(fs.readdirSync(corrupt.dir).some((f) => f.includes('.corrupt-')),
        'corrupt database is preserved as a .corrupt backup');
      assert(Array.isArray(JSON.parse(fs.readFileSync(corrupt.file, 'utf8')).users),
        'recovered database file is valid JSON');
    } finally { await stopExtra(corrupt); }

    const partial = await spawnWithDb(JSON.stringify({
      users: 'not-a-list', seq: 5,
      bookings: [{ id: 'CM-2026-1007' }],
    }));
    try {
      const reg = await fetch(`${partial.extraBase}/api/auth/register`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Partial Admin', email: 'partial@example.com', password: 'partialpass1',
        }),
      });
      const regJson = await reg.json();
      assertEqual(reg.status, 201, 'server tolerates a partial/malformed database');
      const bk = await fetch(`${partial.extraBase}/api/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify({
          photographerId: 'ph12', packageTier: 'Basic', eventType: 'Portrait',
          city: 'Bengaluru', startDate: '2027-09-10', days: 1,
          name: 'Partial Admin', mobile: '9876543210',
        }),
      });
      const bkJson = await bk.json();
      assertEqual(bk.status, 201, 'booking works after partial-DB recovery');
      assertEqual(bkJson.booking.id, 'CM-2026-1008',
        'booking sequence is repaired past existing ids (no duplicates)');
    } finally { await stopExtra(partial); }

    console.log('Extended QA: rate-limit boundary, trusted proxy, secret rotation');
    const spawnServer = async ({ dbFile: file, env = {} }) => {
      const extraPort = await freePort();
      const extra = spawn(process.execPath,
        [path.join(__dirname, '..', 'server.js')], {
          env: {
            ...process.env, PORT: String(extraPort), HOST: '127.0.0.1',
            CAPTUREMOMENTS_DB: file,
            JWT_SECRET: 'test-secret-not-for-production-0123456789',
            ...env,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      const extraBase = `http://127.0.0.1:${extraPort}`;
      await waitForHealth(extraBase, extra);
      return { extra, extraBase };
    };
    const killServer = async (extra) => {
      extra.kill('SIGTERM');
      await Promise.race([
        new Promise((r) => extra.on('exit', r)),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
      if (extra.exitCode === null) extra.kill('SIGKILL');
    };
    const postJson = async (url, body, headers = {}) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      });
      let json = null;
      try { json = await res.json(); } catch (_) { /* ignore */ }
      return { status: res.status, json, headers: res.headers };
    };

    // Rate-limit boundary: register + login share one IP+email bucket.
    const rlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v4-ratelimit-'));
    const rl = await spawnServer({
      dbFile: path.join(rlDir, 'db.json'), env: { AUTH_RATE_LIMIT: '3' },
    });
    try {
      const reg = await postJson(`${rl.extraBase}/api/auth/register`, {
        name: 'Rate Limited', email: 'rl@example.com', password: 'rlpassword1',
      });
      assertEqual(reg.status, 201, 'rate-limit probe: registration is attempt 1');
      const wrong1 = await postJson(`${rl.extraBase}/api/auth/login`,
        { email: 'rl@example.com', password: 'wrongpass' });
      assertEqual(wrong1.status, 401, 'rate-limit probe: wrong login is attempt 2');
      const wrong2 = await postJson(`${rl.extraBase}/api/auth/login`,
        { email: 'rl@example.com', password: 'wrongpass' });
      assertEqual(wrong2.status, 401, 'rate-limit probe: wrong login is attempt 3 (at the limit)');
      const overLimit = await postJson(`${rl.extraBase}/api/auth/login`,
        { email: 'rl@example.com', password: 'rlpassword1' });
      assertEqual(overLimit.status, 429,
        'attempt 4 is rate-limited even with the correct password');
      const otherEmail = await postJson(`${rl.extraBase}/api/auth/login`,
        { email: 'someone-else@example.com', password: 'wrongpass' });
      assertEqual(otherEmail.status, 401,
        'rate limit is per email: a different email is unaffected');
    } finally {
      await killServer(rl.extra);
      fs.rmSync(rlDir, { recursive: true, force: true });
    }

    // Trusted proxy: X-Forwarded-For is believed only with TRUST_PROXY=1,
    // and HSTS appears only when the proxy reports HTTPS.
    const tpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v4-proxy-'));
    const tp = await spawnServer({
      dbFile: path.join(tpDir, 'db.json'),
      env: { AUTH_RATE_LIMIT: '3', TRUST_PROXY: '1' },
    });
    try {
      const httpsHealth = await fetch(`${tp.extraBase}/api/health`,
        { headers: { 'X-Forwarded-Proto': 'https' } });
      assert((httpsHealth.headers.get('strict-transport-security') || '')
        .includes('max-age=31536000'),
      'HSTS is sent when a trusted proxy reports HTTPS');
      const httpHealth = await fetch(`${tp.extraBase}/api/health`);
      assert(!httpHealth.headers.get('strict-transport-security'),
        'no HSTS without the forwarded-HTTPS signal');
      let proxyStatuses = [];
      for (let i = 0; i < 4; i += 1) {
        const attempt = await postJson(`${tp.extraBase}/api/auth/login`,
          { email: 'proxy@example.com', password: 'wrongpass' },
          { 'X-Forwarded-For': `198.51.100.${i + 1}` });
        proxyStatuses.push(attempt.status);
      }
      assert(proxyStatuses.every((s) => s === 401),
        'with TRUST_PROXY=1, distinct forwarded IPs get distinct rate-limit buckets');
    } finally {
      await killServer(tp.extra);
      fs.rmSync(tpDir, { recursive: true, force: true });
    }

    // Secret rotation: restarting with a new JWT_SECRET invalidates old
    // tokens but accounts and passwords survive (the TROUBLESHOOTING flow).
    const rotDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v4-rotate-'));
    const rotDb = path.join(rotDir, 'db.json');
    const rotA = await spawnServer({ dbFile: rotDb });
    let rotToken;
    try {
      const reg = await postJson(`${rotA.extraBase}/api/auth/register`, {
        name: 'Rotate Admin', email: 'rotate@example.com', password: 'rotatepass1',
      });
      assertEqual(reg.status, 201, 'rotation probe: account created before rotation');
      rotToken = reg.json.token;
    } finally { await killServer(rotA.extra); }
    const rotB = await spawnServer({
      dbFile: rotDb,
      env: { JWT_SECRET: 'rotated-secret-not-for-production-9876543210' },
    });
    try {
      const meOld = await fetch(`${rotB.extraBase}/api/auth/me`,
        { headers: { Authorization: `Bearer ${rotToken}` } });
      assertEqual(meOld.status, 401, 'old token is invalid after JWT_SECRET rotation');
      const relogin = await postJson(`${rotB.extraBase}/api/auth/login`,
        { email: 'rotate@example.com', password: 'rotatepass1' });
      assertEqual(relogin.status, 200, 'password login still works after rotation');
      assertEqual(relogin.json.user.role, 'ADMIN', 'admin role survives rotation');
      const meNew = await fetch(`${rotB.extraBase}/api/auth/me`,
        { headers: { Authorization: `Bearer ${relogin.json.token}` } });
      assertEqual(meNew.status, 200, 'new token works after rotation');
    } finally {
      await killServer(rotB.extra);
      fs.rmSync(rotDir, { recursive: true, force: true });
    }


    // --- Final merge: 48-hour advance deadline + simulated payment -------
    console.log('Final merge: advance deadline');
    const advBooking = await api('POST', '/api/bookings', {
      token: custToken,
      body: { photographerId: 'ph8', packageTier: 'Basic', eventType: 'Wedding',
        city: 'Tirupati', startDate: '2028-03-15', days: 1,
        name: 'Priya Customer', mobile: '9876543210' },
    });
    assertEqual(advBooking.status, 201, 'advance-test booking created');
    const advEarly = await api('POST',
      `/api/bookings/${advBooking.json.booking.id}/advance-paid`,
      { token: custToken, body: {} });
    assertEqual(advEarly.status, 409, 'advance cannot be paid while waiting (₹0 due)');
    const advAssign = await api('POST',
      `/api/admin/bookings/${advBooking.json.booking.id}/assign`,
      { token: adminToken, body: { assignedPhotographer: 'ph8' } });
    assertEqual(advAssign.status, 200, 'advance-test booking assigned');
    const dueMs = Date.parse(advAssign.json.booking.advanceDueBy) - Date.now();
    assert(dueMs > 47 * 3600 * 1000 && dueMs <= 48 * 3600 * 1000,
      'advance deadline is 48 hours after assignment');
    const advPaid = await api('POST',
      `/api/bookings/${advBooking.json.booking.id}/advance-paid`,
      { token: custToken, body: {} });
    assertEqual(advPaid.status, 200, 'simulated advance payment recorded');
    assertEqual(advPaid.json.booking.advanceReceived, true, 'advanceReceived is true');
    assertEqual(advPaid.json.booking.advanceDueNow, 0, 'nothing advance-due after payment');
    const advAgain = await api('POST',
      `/api/bookings/${advBooking.json.booking.id}/advance-paid`,
      { token: custToken, body: {} });
    assertEqual(advAgain.status, 409, 'double advance payment is a 409');

    const traversal = await api('GET', '/..%2fserver.js');
    assert(traversal.status === 403 || traversal.status === 404,
      'path traversal outside public/ is refused');
    assert(!traversal.text.includes('CaptureMoments Final — backend'),
      'server source is never served statically');
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    if (child.exitCode === null) child.kill('SIGKILL');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\n${passed} passed, ${failed} failed (${passed + failed} assertions)`);
  if (failed > 0) {
    console.log('Failures:');
    for (const f of failures) console.log(`  - ${f}`);
    console.log('\n--- server log tail ---');
    console.log(serverLog.split('\n').slice(-25).join('\n'));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Test run crashed:', err);
  process.exit(1);
});
