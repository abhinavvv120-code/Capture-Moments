'use strict';
/**
 * CaptureMoments V3 — end-to-end API tests.
 * Spawns the real server on a free port with a throwaway temp database,
 * then exercises the full contract over HTTP with Node's built-in fetch.
 * Run with: npm test   (exit code 0 = all assertions passed)
 */
const { spawn } = require('node:child_process');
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'capturemoments-v3-'));
  const dbFile = path.join(tmpDir, 'db.json');

  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      CAPTUREMOMENTS_DB: dbFile,
      JWT_SECRET: 'test-secret-not-for-production',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  const api = async (method, urlPath, { token, body } = {}) => {
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
    console.log(`CaptureMoments V3 API tests against ${base}\n`);

    // --- Health & meta ---------------------------------------------------
    console.log('Health and meta');
    const health = await api('GET', '/api/health');
    assertEqual(health.status, 200, 'health returns 200');
    assert(health.json.ok === true, 'health ok flag is true');
    assertEqual(health.json.service, 'CaptureMoments', 'health names the service');
    assertEqual(health.json.version, '3.2.0', 'health reports version 3.2.0');
    assert(typeof health.json.time === 'string', 'health includes a timestamp');
    assert(health.headers.get('x-content-type-options') === 'nosniff',
      'security header X-Content-Type-Options present');
    assert((health.headers.get('content-security-policy') || '').includes("default-src 'self'"),
      'Content-Security-Policy header present');

    const meta = await api('GET', '/api/meta');
    assertEqual(meta.json.cities.length, 9, 'meta lists 9 cities');
    assertEqual(meta.json.events.length, 10, 'meta lists 10 events');
    assert(meta.json.cities.every((c) => typeof c.name === 'string'
      && typeof c.count === 'number'), 'meta cities carry name and count');
    assertEqual(meta.json.cities.reduce((s, c) => s + c.count, 0), 12,
      'city counts sum to 12 photographers');
    assertEqual(meta.json.stats.photographers, 12, 'meta stats: 12 photographers');
    assert(meta.json.stats.avgRating > 4.7 && meta.json.stats.avgRating < 5,
      'meta stats: sane average rating');
    assert(meta.json.stats.bookingsCompleted > 2000,
      'meta stats: lifetime bookings completed is substantial');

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

    const search = await api('GET', '/api/photographers?q=karthikeya');
    assertEqual(search.json.total, 1, 'text search finds Karthikeya');
    assertEqual(search.json.photographers[0].city, 'Tirupati',
      'Karthikeya is the Tirupati photographer');

    const budget = await api('GET', '/api/photographers?maxBudget=25000');
    assert(budget.json.photographers.every((p) => p.pricePerDay <= 25000),
      'maxBudget filter caps pricePerDay');
    assert(budget.json.total >= 3, 'budget filter still finds affordable options');

    const priceAsc = await api('GET', '/api/photographers?sort=priceAsc');
    assert(priceAsc.json.photographers[0].pricePerDay
      <= priceAsc.json.photographers[11].pricePerDay, 'sort=priceAsc works');
    assertEqual(priceAsc.json.photographers[0].pricePerDay, 19000,
      'cheapest photographer is ₹19,000/day');
    const priceDesc = await api('GET', '/api/photographers?sort=priceDesc');
    assertEqual(priceDesc.json.photographers[0].pricePerDay, 68000,
      'sort=priceDesc puts ₹68,000/day first');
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
    assertEqual(ph.name, 'Karthikeya Varma', 'detail returns the right photographer');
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
    assertEqual(booking.photographerName, 'Karthikeya Varma',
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

    // V3.1: invented photographer names must be rejected, booking untouched.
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
      body: { assignedPhotographer: 'Karthikeya Varma' },
    });
    assertEqual(assign.status, 200, 'admin assignment succeeds');
    assertEqual(assign.json.booking.status, 'CONFIRMED',
      'assignment moves booking to CONFIRMED');
    assertEqual(assign.json.booking.advanceDueNow, assign.json.booking.advanceAmount,
      '20% advance becomes due after assignment');
    assertEqual(assign.json.booking.assignedPhotographer, 'Karthikeya Varma',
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

    // V3.1: re-assigning a CONFIRMED booking is blocked, no duplicates.
    const reassign = await api('POST',
      `/api/admin/bookings/${booking.id}/assign`, {
        token: adminToken,
        body: { assignedPhotographer: 'Karthikeya Varma' },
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
    // V3.1: dotfiles/sensitive paths 404, never SPA fallback.
    for (const dotPath of ['/.env', '/.git/config', '/css/.hidden', '/.env.local']) {
      const dotRes = await api('GET', dotPath);
      assertEqual(dotRes.status, 404, `dotfile path ${dotPath} is a 404`);
    }
    const traversal = await api('GET', '/..%2fserver.js');
    assert(traversal.status === 403 || traversal.status === 404,
      'path traversal outside public/ is refused');
    assert(!traversal.text.includes('CaptureMoments V3.1 — backend'),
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
