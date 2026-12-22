'use strict';

const db = require('./db');
const config = require('./config');
const auth = require('./auth');
const security = require('./security');
const booking = require('./bookings');
const pricing = require('./pricing');
const aws = require('./aws');

function send(response, status, data, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(data));
}
function requireSession(session) {
  if (!session) throw Object.assign(new Error('Sign in to continue.'), { status: 401, code: 'AUTH_REQUIRED' });
  return session;
}
function requireAdmin(session) {
  requireSession(session);
  if (session.user.role !== 'ADMIN') throw Object.assign(new Error('Admin access is required.'), { status: 403, code: 'ADMIN_REQUIRED' });
  return session.user;
}
function routeMatch(pathname, pattern) {
  const match = pathname.match(pattern);
  return match ? match.slice(1).map((part) => decodeURIComponent(part)) : null;
}
function photographerView(photographer, database) {
  const records = database.reviews.filter((item) => item.photographerId === photographer.id);
  const total = records.reduce((sum, item) => sum + item.rating, 0);
  const reviews = records.map(({ id, author, rating, text, createdAt, sample }) => ({ id, author: author || 'Customer', rating, text, createdAt, sample: Boolean(sample) }));
  return { ...photographer, reviews, reviewCount: records.length, rating: records.length ? Number((total / records.length).toFixed(1)) : null,
    fromPrice: photographer.packages.find((item) => item.id === 'basic')?.price ?? null };
}
function searchPhotographers(database, url) {
  const params = url.searchParams;
  let found = database.photographers.map((item) => photographerView(item, database));
  const text = (params.get('q') || '').trim().toLocaleLowerCase('en-IN');
  if (text) found = found.filter((item) => [item.name, item.city, ...(item.serviceCities || []), ...item.specialties, ...item.languages].join(' ').toLocaleLowerCase('en-IN').includes(text));
  if (params.has('city')) found = found.filter((item) => [item.city, ...(item.serviceCities || [])].some((city) => city.toLowerCase() === params.get('city').toLowerCase()));
  if (params.has('event')) found = found.filter((item) => item.specialties.includes(params.get('event')));
  if (params.has('maxBudget')) found = found.filter((item) => item.packages[0].price <= Number(params.get('maxBudget')));
  const sort = params.get('sort');
  if (sort === 'price-low') found.sort((a, b) => a.fromPrice - b.fromPrice || (b.rating || 0) - (a.rating || 0));
  else if (sort === 'price-high') found.sort((a, b) => b.fromPrice - a.fromPrice || (b.rating || 0) - (a.rating || 0));
  else found.sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.reviewCount - a.reviewCount || a.fromPrice - b.fromPrice);
  return found;
}

async function dispatch(request, response, url) {
  const { method } = request;
  const pathname = url.pathname;
  // Only credential submissions get the strict bucket. Counting GET /api/auth/me
  // (called on every page load) locked people out of login after ~10 refreshes.
  const isCredentialRoute = method === 'POST' && ['/api/auth/login', '/api/auth/register', '/api/auth/change-password'].includes(pathname);
  const limit = security.rateLimit(request, isCredentialRoute);
  if (!limit.allowed) {
    response.setHeader('Retry-After', String(limit.retryAfter));
    send(response, 429, { error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again shortly.' } });
    return true;
  }

  const session = await security.authenticate(request);
  if (method === 'GET' && pathname === '/api/health') {
    send(response, 200, { ok: true, version: config.version, build: config.buildMarker, schemaVersion: db.SCHEMA_VERSION, aws: { region: aws.region(), mode: aws.serviceStatus().mode } }); return true;
  }
  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await security.readJson(request); security.exactFields(body, ['name', 'email', 'password']);
    const result = await auth.register(body);
    send(response, 201, { user: result.user }, { 'Set-Cookie': security.sessionCookie(result.token, 7200, request) }); return true;
  }
  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await security.readJson(request); security.exactFields(body, ['email', 'password']);
    const result = await auth.login(body);
    send(response, 200, { user: result.user }, { 'Set-Cookie': security.sessionCookie(result.token, 7200, request) }); return true;
  }
  if (method === 'POST' && pathname === '/api/auth/logout') {
    await auth.logout(session);
    send(response, 200, { loggedOut: true }, { 'Set-Cookie': security.sessionCookie('', 0, request) }); return true;
  }
  if (method === 'GET' && pathname === '/api/auth/me') {
    send(response, 200, { user: session ? auth.publicUser(session.user) : null }); return true;
  }
  if (method === 'POST' && pathname === '/api/auth/change-password') {
    requireSession(session); const body = await security.readJson(request); security.exactFields(body, ['currentPassword', 'newPassword']);
    await auth.changePassword(session, body); send(response, 200, { changed: true }, { 'Set-Cookie': security.sessionCookie('', 0, request) }); return true;
  }
  if (method === 'GET' && pathname === '/api/photographers') {
    const database = await db.read(); send(response, 200, { photographers: searchPhotographers(database, url) }); return true;
  }
  let match = routeMatch(pathname, /^\/api\/photographers\/([^/]+)\/availability$/);
  if (method === 'GET' && match) { send(response, 200, await booking.availability(match[0], url.searchParams.get('month'))); return true; }
  match = routeMatch(pathname, /^\/api\/photographers\/([^/]+)$/);
  if (method === 'GET' && match) {
    const database = await db.read(); const item = database.photographers.find((entry) => entry.id === match[0]);
    if (!item) throw Object.assign(new Error('Photographer not found.'), { status: 404, code: 'PHOTOGRAPHER_NOT_FOUND' });
    send(response, 200, { photographer: photographerView(item, database) }); return true;
  }
  if (method === 'GET' && pathname === '/api/cities') {
    const database = await db.read();
    const names = [...new Set(database.photographers.flatMap((item) => [item.city, ...(item.serviceCities || [])]))].sort();
    send(response, 200, { cities: names.map((name) => ({ name, photographerCount: database.photographers.filter((item) => item.city === name || (item.serviceCities || []).includes(name)).length })) }); return true;
  }
  if (method === 'GET' && pathname === '/api/events') {
    const database = await db.read();
    const eventTypes = [...new Set(database.photographers.flatMap((item) => item.specialties))].sort();
    send(response, 200, { events: eventTypes.map((event) => ({ name: event, photographerCount: database.photographers.filter((item) => item.specialties.includes(event)).length })) }); return true;
  }
  if (pathname === '/api/bookings' && method === 'GET') { requireSession(session); send(response, 200, { bookings: await booking.list(session.user) }); return true; }
  if (pathname === '/api/bookings' && method === 'POST') {
    requireSession(session); const body = await security.readJson(request);
    security.exactFields(body, ['eventType', 'eventDate', 'days', 'preferredPhotographerId', 'packageId', 'notes']);
    send(response, 201, { booking: await booking.create(session.user, body) }); return true;
  }
  match = routeMatch(pathname, /^\/api\/bookings\/([^/]+)\/cancel$/);
  if (method === 'POST' && match) {
    requireSession(session); const body = await security.readJson(request); security.exactFields(body, ['photographerInformed']);
    send(response, 200, { booking: await booking.cancel(session.user, match[0], body.photographerInformed) }); return true;
  }
  match = routeMatch(pathname, /^\/api\/bookings\/([^/]+)\/reschedule$/);
  if (method === 'POST' && match) {
    requireSession(session); const body = await security.readJson(request); security.exactFields(body, ['eventDate', 'days', 'returnToWaitingList']);
    send(response, 200, { booking: await booking.reschedule(session.user, match[0], body) }); return true;
  }
  match = routeMatch(pathname, /^\/api\/bookings\/([^/]+)\/record-advance$/);
  if (method === 'POST' && match) {
    requireSession(session); const body = await security.readJson(request); security.exactFields(body, []);
    send(response, 200, { booking: await booking.recordAdvance(session.user, match[0]) }); return true;
  }
  match = routeMatch(pathname, /^\/api\/bookings\/([^/]+)\/invoice$/);
  if (method === 'GET' && match) { requireSession(session); send(response, 200, await booking.invoice(session.user, match[0])); return true; }
  match = routeMatch(pathname, /^\/api\/bookings\/([^/]+)$/);
  if (method === 'GET' && match) { requireSession(session); send(response, 200, { booking: await booking.get(session.user, match[0]) }); return true; }
  if (method === 'POST' && pathname === '/api/reviews') {
    requireSession(session); const body = await security.readJson(request); security.exactFields(body, ['bookingId', 'rating', 'text']);
    send(response, 201, { review: await booking.createReview(session.user, body) }); return true;
  }
  if (pathname.startsWith('/api/admin/')) {
    const admin = requireAdmin(session);
    if (method === 'GET' && pathname === '/api/admin/stats') {
      await booking.sweepMissedAdvances(); const database = await db.read();
      send(response, 200, { stats: { photographers: database.photographers.length, customers: database.users.filter((item) => item.role !== 'ADMIN').length, admins: database.users.filter((item) => item.role === 'ADMIN').length,
        waiting: database.bookings.filter((item) => item.status === 'WAITING_LIST').length, confirmed: database.bookings.filter((item) => item.status === 'CONFIRMED').length,
        completed: database.bookings.filter((item) => item.status === 'COMPLETED').length }, sampleData: true }); return true;
    }
    if (method === 'GET' && pathname === '/api/admin/aws-status') { send(response, 200, aws.serviceStatus()); return true; }
    if (method === 'GET' && pathname === '/api/admin/bookings') { send(response, 200, { bookings: await booking.adminBookings() }); return true; }
    if (method === 'GET' && pathname === '/api/admin/notifications') { send(response, 200, { notifications: (await db.read()).notifications }); return true; }
    if (method === 'GET' && pathname === '/api/admin/blocked-dates') { send(response, 200, { blockedDates: (await db.read()).blockedDates }); return true; }
    match = routeMatch(pathname, /^\/api\/admin\/bookings\/([^/]+)\/assign$/);
    if (method === 'POST' && match) { const body = await security.readJson(request); security.exactFields(body, ['photographerId']); send(response, 200, { booking: await booking.assign(admin, match[0], body.photographerId) }); return true; }
    match = routeMatch(pathname, /^\/api\/admin\/bookings\/([^/]+)\/advance-received$/);
    if (method === 'POST' && match) { const body = await security.readJson(request); security.exactFields(body, []); send(response, 200, { booking: await booking.markAdvanceReceived(admin, match[0]) }); return true; }
    match = routeMatch(pathname, /^\/api\/admin\/bookings\/([^/]+)\/complete$/);
    if (method === 'POST' && match) { const body = await security.readJson(request); security.exactFields(body, []); send(response, 200, { booking: await booking.complete(admin, match[0]) }); return true; }
    if (method === 'POST' && pathname === '/api/admin/blocked-dates') {
      const body = await security.readJson(request); security.exactFields(body, ['photographerId', 'date', 'reason']);
      send(response, 201, { blockedDate: await booking.blockDate(admin, body.photographerId, body.date, body.reason) }); return true;
    }
    if (method === 'DELETE' && pathname === '/api/admin/blocked-dates') {
      const body = await security.readJson(request); security.exactFields(body, ['photographerId', 'date']);
      send(response, 200, await booking.unblockDate(body.photographerId, body.date)); return true;
    }
  }
  if (pathname.startsWith('/api/')) throw Object.assign(new Error('API route not found.'), { status: 404, code: 'NOT_FOUND' });
  return false;
}

module.exports = { dispatch };
