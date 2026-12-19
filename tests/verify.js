/**
 * End-to-End Verification Suite for CaptureMoments
 * Runs against an isolated temporary JSON DB on an ephemeral port.
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

process.env.NODE_ENV = 'test';
const { createApp } = require('../server');
const { CITIES, EVENTS } = require('../db/seedData');

function requestJson(baseUrl, method, urlPath, body = null, token = '') {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, baseUrl);
    const headers = {};
    let payload = null;
    if (body !== null) {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const req = http.request(url, { method, headers }, (res) => {
      let raw = '';
      res.on('data', (chunk) => {
        raw += chunk;
      });
      res.on('end', () => {
        let parsed = raw;
        try {
          parsed = JSON.parse(raw);
        } catch {
          // keep raw for static asset checks
        }
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-test-'));
  const tmpDb = path.join(tmpDir, 'db.json');
  const { app } = await createApp({ jsonDbPath: tmpDb });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health check
    const health = await requestJson(baseUrl, 'GET', '/api/health');
    assert.strictEqual(health.status, 200);
    assert.strictEqual(health.data.status, 'ok');

    // 2. Meta filters: exact 9 cities & 10 events
    const meta = await requestJson(baseUrl, 'GET', '/api/photographers/meta/filters');
    assert.strictEqual(meta.data.cities.length, 9);
    assert.strictEqual(meta.data.events.length, 10);
    assert.deepStrictEqual(meta.data.cities, CITIES);
    assert.deepStrictEqual(meta.data.events, EVENTS);

    // 3. 12 seeded photographers + static image availability
    const allPhotog = await requestJson(baseUrl, 'GET', '/api/photographers');
    assert.strictEqual(allPhotog.status, 200);
    assert.strictEqual(allPhotog.data.photographers.length, 12);
    for (const p of allPhotog.data.photographers) {
      const imgRes = await requestJson(baseUrl, 'GET', p.photo);
      assert.strictEqual(imgRes.status, 200, `Photo missing: ${p.photo}`);
      assert.strictEqual(p.packages.length, 3, `Expected 3 packages for ${p.id}`);
    }

    // 4. Filter & sort checks
    const udaipur = await requestJson(baseUrl, 'GET', '/api/photographers?city=Udaipur');
    assert.strictEqual(udaipur.data.photographers.length, 1);
    assert.strictEqual(udaipur.data.photographers[0].name, 'Aarav Sharma');

    const sortedAsc = await requestJson(baseUrl, 'GET', '/api/photographers?sort=price_asc');
    assert(sortedAsc.data.photographers[0].pricePerDay <= sortedAsc.data.photographers[1].pricePerDay);

    // 5. Signup & Login (hashed passwords, no passwordHash leaked)
    const signupRes = await requestJson(baseUrl, 'POST', '/api/auth/signup', {
      name: 'Priya Test',
      email: 'priya@example.com',
      phone: '9876543210',
      password: 'testpass123',
    });
    assert.strictEqual(signupRes.status, 201);
    assert(signupRes.data.token);
    assert.strictEqual(signupRes.data.user.passwordHash, undefined);
    const customerToken = signupRes.data.token;

    const badLogin = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: 'priya@example.com',
      password: 'wrongpassword',
    });
    assert.strictEqual(badLogin.status, 401);

    // 6. First-time admin setup (once only)
    const adminStatus1 = await requestJson(baseUrl, 'GET', '/api/auth/admin-status');
    assert.strictEqual(adminStatus1.data.hasAdmin, false);

    const adminSetup = await requestJson(baseUrl, 'POST', '/api/auth/setup-admin', {
      name: 'Admin User',
      email: 'admin@example.com',
      password: 'adminpass123',
    });
    assert.strictEqual(adminSetup.status, 201);
    const adminToken = adminSetup.data.token;

    const adminSetupTwice = await requestJson(baseUrl, 'POST', '/api/auth/setup-admin', {
      name: 'Hack Admin',
      email: 'hack@example.com',
      password: 'hackpass123',
    });
    assert.strictEqual(adminSetupTwice.status, 403);

    // 7. Favourite & Review
    const favRes = await requestJson(baseUrl, 'POST', '/api/photographers/p1/favourite', {}, customerToken);
    assert.strictEqual(favRes.status, 200);
    assert.strictEqual(favRes.data.isFavourite, true);

    const revRes = await requestJson(
      baseUrl,
      'POST',
      '/api/photographers/p1/reviews',
      { rating: 5, eventType: 'Wedding', comment: 'Spectacular royal coverage!' },
      customerToken
    );
    assert.strictEqual(revRes.status, 201);

    // 8. Booking creation -> WAITING_LIST + 20% advance + double-booking guard
    const futureDate = '2027-02-14';
    const bookingRes = await requestJson(
      baseUrl,
      'POST',
      '/api/bookings',
      {
        photographerId: 'p1',
        packageTier: 'Standard',
        eventType: 'Wedding',
        city: 'Udaipur',
        eventDate: futureDate,
        days: 2,
        customerPhone: '9876543210',
        venue: 'City Palace Courtyard',
      },
      customerToken
    );
    assert.strictEqual(bookingRes.status, 201);
    const bk = bookingRes.data.booking;
    assert.strictEqual(bk.status, 'WAITING_LIST');
    assert.strictEqual(bk.totalPrice, bk.packagePricePerDay * 2);
    assert.strictEqual(bk.advanceAmount, Math.round(bk.totalPrice * 0.2));

    // Double booking on overlapping day 2 (2027-02-15) must fail with 409!
    const doubleBook = await requestJson(
      baseUrl,
      'POST',
      '/api/bookings',
      {
        photographerId: 'p1',
        packageTier: 'Basic',
        eventType: 'Engagement',
        city: 'Udaipur',
        eventDate: '2027-02-15',
        days: 1,
        customerPhone: '9876543210',
      },
      customerToken
    );
    assert.strictEqual(doubleBook.status, 409);

    // Date filter on GET /api/photographers should exclude p1 on 2027-02-15
    const dateFiltered = await requestJson(baseUrl, 'GET', '/api/photographers?city=Udaipur&date=2027-02-15');
    assert.strictEqual(dateFiltered.status, 200);
    assert.strictEqual(dateFiltered.data.photographers.length, 0);

    // 9. Admin assigns cameraman -> CONFIRMED
    const confirmRes = await requestJson(
      baseUrl,
      'PATCH',
      `/api/admin/bookings/${bk.id}/confirm`,
      { cameramanName: 'Arjun Deshpande (Lead Candid)' },
      adminToken
    );
    assert.strictEqual(confirmRes.status, 200);
    assert.strictEqual(confirmRes.data.booking.status, 'CONFIRMED');
    assert.strictEqual(confirmRes.data.booking.assignedCameraman, 'Arjun Deshpande (Lead Candid)');

    const overviewRes = await requestJson(baseUrl, 'GET', '/api/admin/overview', null, adminToken);
    assert.strictEqual(overviewRes.status, 200);
    assert.strictEqual(overviewRes.data.stats.confirmedCount, 1);
    assert.strictEqual(overviewRes.data.stats.totalRevenue, bk.totalPrice);

    // 10. Cancellation requires photographerInformed === true
    const cancelFail = await requestJson(
      baseUrl,
      'PATCH',
      `/api/bookings/${bk.id}/cancel`,
      { photographerInformed: false },
      customerToken
    );
    assert.strictEqual(cancelFail.status, 400);

    const cancelOk = await requestJson(
      baseUrl,
      'PATCH',
      `/api/bookings/${bk.id}/cancel`,
      { photographerInformed: true, cancelReason: 'Rescheduled' },
      customerToken
    );
    assert.strictEqual(cancelOk.status, 200);
    assert.strictEqual(cancelOk.data.booking.status, 'CANCELLED');

    // Date is now free for rebooking!
    const rebook = await requestJson(
      baseUrl,
      'POST',
      '/api/bookings',
      {
        photographerId: 'p1',
        packageTier: 'Basic',
        eventType: 'Engagement',
        city: 'Udaipur',
        eventDate: futureDate,
        days: 1,
        customerPhone: '9876543210',
      },
      customerToken
    );
    assert.strictEqual(rebook.status, 201);

    console.log('ALL CAPTUREMOMENTS VERIFICATION TESTS PASSED!');
  } finally {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
