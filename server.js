'use strict';
/**
 * ===========================================================================
 * CaptureMoments V4 — backend API + static file server
 * AWS-Powered Photographer Booking System (solo backup build)
 * ===========================================================================
 *
 * Zero-dependency Node.js (built-in modules only: http, fs, path, crypto,
 * url). No `npm install` is ever required, which keeps the EC2 deployment
 * story trivial: copy the folder, run `node server.js`.
 *
 * How each local piece maps to AWS (the viva story, also in README.md):
 *   public/ static files ....... Amazon S3 + CloudFront
 *   this Node API .............. Amazon EC2 (behind Nginx / PM2)
 *   data/db.json ............... Amazon RDS MySQL (see db/schema.sql)
 *   notification log entries ... Amazon SNS + Lambda (email/SMS)
 *   ADMIN / CUSTOMER roles ..... AWS IAM roles, least privilege
 *   JSON request logs .......... Amazon CloudWatch Logs + Alarms
 *   rate limits / budgets ...... AWS Billing Alarm + Budgets
 *
 * Product rules enforced here (not just in the UI):
 *   1. A new booking is WAITING_LIST and the customer pays ₹0 now.
 *   2. The 20% advance becomes due only after an admin assigns a
 *      photographer and the booking turns CONFIRMED.
 *   3. Cancellation requires explicit confirmation that the photographer
 *      has been informed (photographerInformed: true), else HTTP 400.
 *   4. A photographer can never be double-booked on overlapping dates,
 *      including their pre-booked seed calendar (HTTP 409).
 *   5. Reviews are accepted only from customers with a CONFIRMED or
 *      COMPLETED booking with that photographer, one review per booking.
 *   6. The first registered account becomes ADMIN; everyone else CUSTOMER.
 *
 * Security posture:
 *   - Passwords hashed with scrypt (per-user random salt, timing-safe
 *     comparison). Plain passwords are never stored or logged.
 *   - Session tokens are HMAC-SHA256 signed with an expiry claim.
 *   - Auth endpoints are rate-limited per IP + email.
 *   - Every input is validated and length-capped; strings are trimmed and
 *     control characters stripped before storage.
 *   - Security headers on every response; static serving is locked inside
 *     public/ (path-traversal safe) with ETag / cache handling.
 *   - Request bodies are size-capped; malformed JSON is a clean 400.
 *
 * Environment variables (see .env.example):
 *   PORT                 listen port               (default 3000)
 *   HOST                 listen host               (default 0.0.0.0)
 *   JWT_SECRET           token signing secret      (random per boot if unset;
 *                        set it in production so tokens survive restarts)
 *   CAPTUREMOMENTS_DB    path to the JSON database (default data/db.json;
 *                        tests point this at a temp file)
 *   AUTH_RATE_LIMIT      auth attempts per window  (default 30 / 10 min)
 *   TRUST_PROXY          set to 1 only behind a trusted proxy (Nginx /
 *                        CloudFront) so X-Forwarded-For may be believed;
 *                        otherwise it is ignored (it is client-spoofable)
 * ===========================================================================
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { CITIES, EVENTS, PHOTOGRAPHERS, SEED_REVIEWS } = require('./seed');

// ---------------------------------------------------------------------------
// 1. Configuration
// ---------------------------------------------------------------------------

const SERVICE_NAME = 'CaptureMoments';
const VERSION = '4.0.0';
const PORT = (() => {
  const parsed = Number(process.env.PORT);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535
    ? parsed : 3000;
})();
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_FILE = process.env.CAPTUREMOMENTS_DB
  ? path.resolve(process.env.CAPTUREMOMENTS_DB)
  : path.join(DATA_DIR, 'db.json');

// Token signing secret. In AWS this comes from the EC2 environment /
// Secrets Manager; locally a random per-boot secret is fine (it simply
// means everyone signs in again after a restart).
const TOKEN_SECRET = process.env.JWT_SECRET || crypto.randomBytes(48).toString('hex');
if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
  // Not fatal for a local demo, but never ship a short signing secret.
  console.error(JSON.stringify({
    level: 'warn', event: 'weak_jwt_secret',
    hint: 'JWT_SECRET is under 32 characters; generate a long random value.',
  }));
}
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_BODY_BYTES = 64 * 1024; // 64 KB is plenty for our JSON payloads
const AUTH_RATE_LIMIT = Math.max(
  1, Math.floor(Number(process.env.AUTH_RATE_LIMIT)) || 30,
);
const TRUST_PROXY = ['1', 'true', 'yes'].includes(
  String(process.env.TRUST_PROXY || '').toLowerCase(),
);
const AUTH_RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const ADVANCE_RATE = 0.2; // 20% advance, due only after assignment
const MAX_BOOKING_DAYS = 7;

// ---------------------------------------------------------------------------
// 2. Structured logging (CloudWatch-style: one JSON object per line)
// ---------------------------------------------------------------------------

function logEvent(level, event, fields = {}) {
  const entry = {
    time: new Date().toISOString(),
    level,
    service: SERVICE_NAME,
    version: VERSION,
    event,
    ...fields,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else console.log(line);
}

function logRequest(req, res, startedAt, route) {
  logEvent('info', 'http_request', {
    method: req.method,
    path: route,
    status: res.statusCode,
    durationMs: Math.round(performance.now() - startedAt),
    ip: clientIp(req),
  });
}

function clientIp(req) {
  // X-Forwarded-For is only believable when a trusted proxy in front of
  // us sets it. Directly exposed, any client could rotate the header to
  // dodge the auth rate limit, so it is ignored unless TRUST_PROXY=1.
  if (TRUST_PROXY) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
      return forwarded.split(',')[0].trim();
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

// ---------------------------------------------------------------------------
// 3. Local JSON database (RDS MySQL in the AWS phase)
//
// Shape: { users, bookings, reviews, notifications, seq }
//   users         registered accounts (passwordHash, never plain text)
//   bookings      customer bookings with full status timeline
//   reviews       user-written reviews only; seed reviews live in seed.js
//                 and are merged at read time
//   notifications simulated SNS messages (booking created/confirmed/...)
//   seq           next booking number (CM-2026-1001, 1002, ...)
//
// Writes are atomic (write temp file, then rename) so a crash mid-write
// can never leave a half-written database behind.
// ---------------------------------------------------------------------------

function emptyDb() {
  return { users: [], bookings: [], reviews: [], notifications: [], seq: 1001 };
}

function loadDb() {
  const dir = path.dirname(DB_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const fresh = emptyDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(fresh, null, 2));
    logEvent('info', 'db_created', { file: DB_FILE });
    return fresh;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('database root is not an object');
    }
    // Tolerate older/partial files: fill in any missing collections and
    // drop anything that is not a list of records, so a hand-edited or
    // half-migrated file can never crash a request handler later.
    const clean = emptyDb();
    const isRow = (row) => row !== null && typeof row === 'object' && !Array.isArray(row);
    const rows = (key) => (Array.isArray(parsed[key]) ? parsed[key].filter(isRow) : []);
    // Keep only rows carrying the fields handlers rely on; a truncated
    // or hand-mangled record is dropped instead of crashing requests.
    clean.users = rows('users').filter((u) => u.id && u.email && u.passwordHash);
    clean.bookings = rows('bookings').filter((b) => b.id && b.userId
      && b.photographerId && /^\d{4}-\d{2}-\d{2}$/.test(String(b.startDate || ''))
      && Number.isInteger(b.days) && b.days >= 1
      && ['WAITING_LIST', 'CONFIRMED', 'COMPLETED', 'CANCELLED'].includes(b.status)
      && Array.isArray(b.timeline));
    clean.reviews = rows('reviews').filter((r) => r.id && r.photographerId);
    clean.notifications = rows('notifications').filter((n) => n.id && n.type && n.message);
    // Booking ids must never repeat: the next sequence is at least 1001
    // and always past every id present in the file (even a dropped row),
    // in case `seq` itself was lost or reset.
    const maxExisting = rows('bookings').reduce((max, booking) => {
      const match = /^CM-\d{4}-(\d+)$/.exec(String(booking.id || ''));
      return match ? Math.max(max, Number(match[1])) : max;
    }, 1000);
    const storedSeq = Number.isInteger(parsed.seq) ? parsed.seq : 1001;
    clean.seq = Math.max(1001, storedSeq, maxExisting + 1);
    return clean;
  } catch (err) {
    // A corrupt DB must never take the whole app down. Keep the broken
    // file for inspection and start clean.
    const backup = `${DB_FILE}.corrupt-${Date.now()}`;
    try { fs.renameSync(DB_FILE, backup); } catch (_) { /* ignore */ }
    logEvent('error', 'db_corrupt_reset', { backup, message: err.message });
    const fresh = emptyDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(fresh, null, 2));
    return fresh;
  }
}

let db = loadDb();

function saveDb() {
  // Atomic replace: write + fsync a temp file in the same directory,
  // then rename over the database. A crash can leave the old file or
  // the new file, never a half-written one. The pid in the temp name
  // keeps two processes pointed at one DB from clobbering each other's
  // temp file (the JSON store is still single-instance by design —
  // RDS is the multi-instance answer, see db/schema.sql).
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, JSON.stringify(db, null, 2));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, DB_FILE);
}

// ---------------------------------------------------------------------------
// 4. Password hashing (scrypt) and session tokens (HMAC-SHA256)
//
// scrypt is deliberately slow and memory-hard, which makes offline
// brute-forcing of a leaked hash expensive. Each user gets a random salt.
// Tokens are a compact `payload.signature` pair (JWT-shaped, no library):
// the payload carries subject, role, name and expiry; the signature makes
// any tampering detectable. Verification uses timingSafeEqual.
// ---------------------------------------------------------------------------

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

// Verified against when the email does not exist, so login response
// time does not reveal whether an account is registered.
const DUMMY_PASSWORD_HASH = hashPassword(crypto.randomBytes(24).toString('hex'));

function base64urlEncode(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

function signToken(user) {
  const payload = {
    sub: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = base64urlEncode(payload);
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${signature}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  if (!body || !signature) return null;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    return payload;
  } catch (_) {
    return null;
  }
}

/** Returns the token payload for a request, or null when unauthenticated. */
function authenticate(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  return verifyToken(match[1].trim());
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

// ---------------------------------------------------------------------------
// 5. Rate limiting (auth endpoints)
//
// Fixed-window counter keyed by IP + email. This blunts credential
// stuffing against /api/auth/login without inconveniencing real users:
// 30 attempts per 10 minutes is far above human typing speed.
// ---------------------------------------------------------------------------

const authAttempts = new Map(); // key -> { count, windowStart }

function authRateLimited(req, email) {
  const key = `${clientIp(req)}|${String(email || '').toLowerCase()}`;
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || now - entry.windowStart >= AUTH_RATE_WINDOW_MS) {
    authAttempts.set(key, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > AUTH_RATE_LIMIT;
}

// Periodically drop stale buckets so the map cannot grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of authAttempts) {
    if (now - entry.windowStart >= AUTH_RATE_WINDOW_MS) authAttempts.delete(key);
  }
}, AUTH_RATE_WINDOW_MS).unref();

// ---------------------------------------------------------------------------
// 6. Input validation & sanitisation helpers
//
// Every handler validates before it touches state, and every failure is a
// clean HTTP 400 with { error: "..." } — the frontend can show the message
// verbatim. Strings are trimmed, control characters stripped and lengths
// capped, so stored data is always display-safe.
// ---------------------------------------------------------------------------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function badRequest(message) { return new HttpError(400, message); }
function unauthorized(message = 'Sign in required') { return new HttpError(401, message); }
function forbidden(message = 'You do not have access to this') { return new HttpError(403, message); }
function notFound(message = 'Not found') { return new HttpError(404, message); }
function conflict(message) { return new HttpError(409, message); }

function cleanString(value, maxLength) {
  if (typeof value !== 'string') return '';
  // Strip ASCII control characters (except none are legitimate here).
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLength);
}

function requireString(value, field, maxLength, minLength = 1) {
  const cleaned = cleanString(value, maxLength);
  if (cleaned.length < minLength) {
    throw badRequest(minLength > 1
      ? `${field} must be at least ${minLength} characters`
      : `${field} is required`);
  }
  return cleaned;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function requireEmail(value) {
  const email = cleanString(value, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest('Please enter a valid email address');
  return email;
}

/** Indian mobile: 10 digits starting 6-9, optional +91 / spaces / dashes. */
function cleanMobile(value) {
  if (value === undefined || value === null || value === '') return '';
  const digits = String(value).replace(/[\s-]/g, '').replace(/^\+91/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw badRequest('Please enter a valid 10-digit Indian mobile number');
  }
  return digits;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseDateOnly(value, field) {
  const text = cleanString(value, 10);
  if (!DATE_RE.test(text)) throw badRequest(`${field} must be a date (YYYY-MM-DD)`);
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw badRequest(`${field} is not a real calendar date`);
  }
  return text;
}

function addDays(dateOnly, days) {
  const d = new Date(`${dateOnly}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Inclusive list of YYYY-MM-DD strings from startDate for `days` days. */
function expandDates(startDate, days) {
  const out = [];
  for (let i = 0; i < days; i += 1) out.push(addDays(startDate, i));
  return out;
}

/** Today's calendar date in India (the product's timezone), YYYY-MM-DD. */
function todayInIndia() {
  // en-CA formats as YYYY-MM-DD; using UTC here would let a same-day
  // booking through in the early IST morning (UTC is still yesterday).
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function rangesOverlap(aStart, aDays, bStart, bDays) {
  const aEnd = addDays(aStart, aDays - 1);
  const bEnd = addDays(bStart, bDays - 1);
  return aStart <= bEnd && bStart <= aEnd; // ISO dates compare lexicographically
}

// ---------------------------------------------------------------------------
// 7. Catalogue access: seed data merged with live user data
//
// The seed catalogue is immutable. Two things change at runtime and are
// merged in at read time:
//   - bookedDates grow as customers book (WAITING_LIST and CONFIRMED
//     bookings both hold their dates; CANCELLED bookings release them).
//   - reviews grow as eligible customers write them; reviewsCount and the
//     rating distribution move with them so numbers stay consistent.
// ---------------------------------------------------------------------------

const photographerById = new Map(PHOTOGRAPHERS.map((p) => [p.id, p]));

function liveBookedDates(photographer) {
  const dates = new Set(photographer.bookedDates);
  for (const booking of db.bookings) {
    if (booking.photographerId !== photographer.id
      && booking.assignedPhotographerId !== photographer.id) continue;
    if (booking.status === 'CANCELLED') continue;
    for (const d of expandDates(booking.startDate, booking.days)) dates.add(d);
  }
  return [...dates].sort();
}

function reviewsFor(photographerId) {
  const userReviews = db.reviews.filter((r) => r.photographerId === photographerId);
  const seedReviews = SEED_REVIEWS.filter((r) => r.photographerId === photographerId);
  return [...userReviews, ...seedReviews]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function ratingDistributionFor(photographer) {
  const distribution = { ...photographer.ratingDistribution };
  for (const review of db.reviews) {
    if (review.photographerId !== photographer.id) continue;
    const bucket = String(Math.min(5, Math.max(1, Math.round(review.rating))));
    distribution[bucket] = (distribution[bucket] || 0) + 1;
  }
  return distribution;
}

function liveReviewsCount(photographer) {
  const extra = db.reviews.filter((r) => r.photographerId === photographer.id).length;
  return photographer.reviewsCount + extra;
}

/** Card-level summary used by the listing endpoint. */
function photographerSummary(photographer) {
  return {
    id: photographer.id,
    name: photographer.name,
    city: photographer.city,
    state: photographer.state,
    rating: photographer.rating,
    reviewsCount: liveReviewsCount(photographer),
    pricePerDay: photographer.pricePerDay,
    basePrice: photographer.basePrice,
    image: photographer.image,
    specialties: photographer.specialties,
    verified: photographer.verified,
    badge: photographer.badge,
    responseTime: photographer.responseTime,
    years: photographer.years,
    yearsExperience: photographer.yearsExperience,
    eventsShot: photographer.eventsShot,
    weddingsShot: photographer.weddingsShot,
    languages: photographer.languages,
    bookedDates: liveBookedDates(photographer),
  };
}

/** Full profile used by the detail endpoint. */
function photographerDetail(photographer) {
  return {
    ...photographerSummary(photographer),
    bio: photographer.bio,
    equipment: photographer.equipment,
    packages: photographer.packages,
    portfolio: photographer.portfolio,
    reviews: reviewsFor(photographer.id),
    ratingDistribution: ratingDistributionFor(photographer),
  };
}

// ---------------------------------------------------------------------------
// 8. Notifications (SNS + Lambda in AWS; a persisted log locally)
//
// Every meaningful booking transition records a notification exactly the
// way the SNS topic would receive it. The admin dashboard reads this log,
// which doubles as the demo evidence that "SNS would email the customer".
// ---------------------------------------------------------------------------

function recordNotification(type, message, bookingId = null) {
  const notification = {
    id: `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    type,
    message,
    channel: 'SNS (simulated)',
    bookingId,
    createdAt: new Date().toISOString(),
  };
  db.notifications.unshift(notification);
  // Keep the log bounded; the newest 200 entries are plenty for a demo.
  db.notifications = db.notifications.slice(0, 200);
  logEvent('info', 'notification_recorded', { type, bookingId });
  return notification;
}

// ---------------------------------------------------------------------------
// 9. Booking helpers
// ---------------------------------------------------------------------------

const BOOKING_STATUSES = ['WAITING_LIST', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];

function timelineEntry(status, note) {
  return { status, note, at: new Date().toISOString() };
}

/**
 * Serialise a booking for API responses. The stored record already carries
 * every field the frontend needs; this adds derived, always-consistent
 * values (photographer name/image, end date, what is due right now) and
 * compatibility aliases (eventDate/customerName from V2 payloads).
 */
function bookingView(booking) {
  const photographer = photographerById.get(booking.photographerId);
  return {
    ...booking,
    photographerName: photographer ? photographer.name : booking.photographerName,
    photographerImage: photographer ? photographer.image : null,
    photographerCity: photographer ? photographer.city : booking.city,
    eventDate: booking.startDate,
    endDate: addDays(booking.startDate, booking.days - 1),
    customerName: booking.name,
    // The single most important money rule in the product:
    // ₹0 while waiting, the 20% advance once a photographer is assigned.
    advanceDueNow: booking.status === 'CONFIRMED' ? booking.advanceAmount : 0,
  };
}

function findBookingOr404(id) {
  const booking = db.bookings.find((b) => b.id === id);
  if (!booking) throw notFound('Booking not found');
  return booking;
}

/**
 * Double-booking guard. A photographer is unavailable when the requested
 * range overlaps (a) their pre-booked seed calendar or (b) any existing
 * non-cancelled booking. Overlap is date-range based, so multi-day
 * bookings block every day they touch.
 */
function assertPhotographerAvailable(photographer, startDate, days, excludeBookingId = null) {
  const requested = new Set(expandDates(startDate, days));
  for (const booked of photographer.bookedDates) {
    if (requested.has(booked)) {
      throw conflict(
        `${photographer.name} is already booked on ${booked}. Please pick another date.`,
      );
    }
  }
  for (const other of db.bookings) {
    if (other.id === excludeBookingId) continue;
    // A booking holds its dates for the photographer it was made with
    // and, once assigned, for the assigned photographer too.
    if (other.photographerId !== photographer.id
      && other.assignedPhotographerId !== photographer.id) continue;
    if (other.status === 'CANCELLED') continue;
    if (rangesOverlap(startDate, days, other.startDate, other.days)) {
      throw conflict(
        `${photographer.name} is already booked on those dates. Please pick another date.`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// 10. HTTP plumbing: JSON responses, body parsing, security headers
// ---------------------------------------------------------------------------

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType && !contentType.startsWith('application/json')) {
      req.resume();
      return reject(new HttpError(415, 'Content-Type must be application/json'));
    }
    const chunks = [];
    let total = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        // Keep draining (discarding) so the client still receives a
        // clean 400 instead of a reset socket; memory stays capped.
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) return reject(badRequest('Request body is too large'));
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) return resolve({});
      try {
        const parsed = JSON.parse(text);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(badRequest('Request body must be a JSON object'));
        }
        return resolve(parsed);
      } catch (_) {
        return reject(badRequest('Request body is not valid JSON'));
      }
    });
    req.on('error', () => reject(badRequest('Could not read request body')));
  });
}

/**
 * Security headers on every response. The CSP allows the app's own assets,
 * Google Fonts and Unsplash images — exactly what the frontend uses, and
 * nothing else. In AWS these same headers are set by CloudFront.
 */
function applySecurityHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  // HSTS only when a trusted proxy tells us the request arrived over
  // HTTPS — sending it from a plain-HTTP localhost demo would be wrong.
  if (TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      // The sha256 hash whitelists exactly the inline theme-bootstrap
      // script in public/index.html — no 'unsafe-inline' for scripts.
      // If that inline script ever changes, update this hash.
      "script-src 'self' 'sha256-PZwG1o0I0kWU7/uas1xN2a7yUBciGY9gUcDRtTcjQlg='",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https://images.unsplash.com https://picsum.photos https://fastly.picsum.photos",
      "object-src 'none'",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  );
}

function requireAuth(req) {
  const payload = authenticate(req);
  if (!payload) throw unauthorized();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user) throw unauthorized('Account no longer exists. Please sign in again.');
  return user;
}

function requireAdmin(req) {
  const user = requireAuth(req);
  if (user.role !== 'ADMIN') throw forbidden('Admin access only');
  return user;
}

// ---------------------------------------------------------------------------
// 11. Route handlers — discovery (health, meta, photographers)
// ---------------------------------------------------------------------------

function handleHealth(req, res) {
  sendJson(res, 200, {
    ok: true,
    service: SERVICE_NAME,
    version: VERSION,
    time: new Date().toISOString(),
  });
}

function handleMeta(req, res) {
  const cities = CITIES.map((city) => ({
    name: city.name,
    state: city.state,
    count: PHOTOGRAPHERS.filter((p) => p.city === city.name).length,
  }));
  const avgRating = PHOTOGRAPHERS.reduce((sum, p) => sum + p.rating, 0)
    / PHOTOGRAPHERS.length;
  // "Bookings completed" is a trust stat: the catalogue's lifetime events
  // plus anything completed through this app instance.
  const lifetimeEvents = PHOTOGRAPHERS.reduce((sum, p) => sum + p.eventsShot, 0);
  const completedHere = db.bookings.filter((b) => b.status === 'COMPLETED').length;
  sendJson(res, 200, {
    cities,
    events: EVENTS,
    stats: {
      photographers: PHOTOGRAPHERS.length,
      cities: CITIES.length,
      events: EVENTS.length,
      avgRating: Math.round(avgRating * 100) / 100,
      bookingsCompleted: lifetimeEvents + completedHere,
    },
  });
}

/**
 * GET /api/photographers
 * Filters (all optional, combinable):
 *   city       exact city name            e.g. ?city=Hyderabad
 *   event      specialty contains event   e.g. ?event=Wedding
 *   q          free text over name/city/specialties/languages
 *   maxBudget  Basic price ceiling (₹/day)
 *   sort       rating (default) | priceAsc | priceDesc | reviews
 *   favOnly    favourite ids, comma-separated (e.g. favOnly=ph1,ph8);
 *              `favOnly=true&favs=ph1,ph8` is also accepted. Favourites
 *              live in the browser, so the ids travel with the request.
 */
function handleListPhotographers(req, res, url) {
  const params = url.searchParams;
  const city = cleanString(params.get('city') || '', 60);
  const event = cleanString(params.get('event') || '', 60);
  const query = cleanString(params.get('q') || '', 120).toLowerCase();
  const maxBudgetRaw = params.get('maxBudget');
  const sort = cleanString(params.get('sort') || 'rating', 20);

  if (city && !CITIES.some((c) => c.name === city)) {
    throw badRequest(`Unknown city: ${city}`);
  }
  if (event && !EVENTS.includes(event)) {
    throw badRequest(`Unknown event type: ${event}`);
  }
  let maxBudget = null;
  if (maxBudgetRaw !== null && maxBudgetRaw !== '') {
    maxBudget = Number(maxBudgetRaw);
    if (!Number.isFinite(maxBudget) || maxBudget < 0) {
      throw badRequest('maxBudget must be a positive number');
    }
  }

  // Favourites: accept ids in favOnly itself or in a companion favs param.
  const favOnlyRaw = params.get('favOnly');
  const favsRaw = params.get('favs') || '';
  let favouriteIds = null;
  if (favOnlyRaw !== null && favOnlyRaw !== '' && favOnlyRaw !== 'false') {
    const source = favOnlyRaw === 'true' ? favsRaw : favOnlyRaw;
    favouriteIds = new Set(
      source.split(',').map((s) => s.trim()).filter(Boolean),
    );
  }

  let list = [...PHOTOGRAPHERS];
  if (favouriteIds) list = list.filter((p) => favouriteIds.has(p.id));
  if (city) list = list.filter((p) => p.city === city);
  if (event) list = list.filter((p) => p.specialties.includes(event));
  if (maxBudget !== null) list = list.filter((p) => p.pricePerDay <= maxBudget);
  if (query) {
    list = list.filter((p) => {
      const haystack = [
        p.name, p.city, p.state,
        ...p.specialties, ...p.languages,
      ].join(' ').toLowerCase();
      return query.split(/\s+/).every((word) => haystack.includes(word));
    });
  }

  switch (sort) {
    case 'priceAsc':
    case 'price_asc':
      list.sort((a, b) => a.pricePerDay - b.pricePerDay || b.rating - a.rating);
      break;
    case 'priceDesc':
    case 'price_desc':
      list.sort((a, b) => b.pricePerDay - a.pricePerDay || b.rating - a.rating);
      break;
    case 'reviews':
      list.sort((a, b) => liveReviewsCount(b) - liveReviewsCount(a));
      break;
    case 'rating':
    default:
      list.sort((a, b) => b.rating - a.rating
        || liveReviewsCount(b) - liveReviewsCount(a));
      break;
  }

  const photographers = list.map(photographerSummary);
  sendJson(res, 200, { photographers, total: photographers.length });
}

function handleGetPhotographer(req, res, id) {
  const photographer = photographerById.get(id);
  if (!photographer) throw notFound('Photographer not found');
  sendJson(res, 200, { photographer: photographerDetail(photographer) });
}

// ---------------------------------------------------------------------------
// 12. Route handlers — authentication
//
// The first account ever registered becomes ADMIN (the owner sets the app
// up by creating their own account first); every later account is a
// CUSTOMER. There is deliberately no way to self-promote afterwards.
// ---------------------------------------------------------------------------

async function handleRegister(req, res) {
  const body = await readJsonBody(req);
  const name = requireString(body.name, 'Name', 80, 2);
  const email = requireEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 6) {
    throw badRequest('Password must be at least 6 characters');
  }
  if (password.length > 128) {
    throw badRequest('Password must be at most 128 characters');
  }
  if (authRateLimited(req, email)) {
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  }
  if (db.users.some((u) => u.email === email)) {
    throw conflict('Email already registered. Please sign in.');
  }
  const user = {
    id: `u-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    name,
    email,
    passwordHash: hashPassword(password),
    role: db.users.length === 0 ? 'ADMIN' : 'CUSTOMER',
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  saveDb();
  logEvent('info', 'user_registered', { userId: user.id, role: user.role });
  sendJson(res, 201, { token: signToken(user), user: publicUser(user) });
}

async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const email = requireEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) throw badRequest('Password is required');
  if (authRateLimited(req, email)) {
    throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.');
  }
  const user = db.users.find((u) => u.email === email);
  // Same message and same scrypt cost either way: never reveal whether
  // the email exists, by wording or by timing.
  const passwordOk = verifyPassword(
    password, user ? user.passwordHash : DUMMY_PASSWORD_HASH,
  );
  if (!user || !passwordOk) {
    logEvent('info', 'login_failed', { email });
    throw unauthorized('Invalid email or password');
  }
  logEvent('info', 'user_login', { userId: user.id, role: user.role });
  sendJson(res, 200, { token: signToken(user), user: publicUser(user) });
}

function handleMe(req, res) {
  const user = requireAuth(req);
  sendJson(res, 200, { user: publicUser(user) });
}

// ---------------------------------------------------------------------------
// 13. Route handlers — bookings
//
// Lifecycle:  WAITING_LIST ──(admin assigns)──▶ CONFIRMED ──▶ COMPLETED
//                  │                              │
//                  └────────(informed)────────────┴──▶ CANCELLED
// Money:      ₹0 due on the waiting list; 20% advance due on confirmation;
//             80% balance before the event. Amounts are computed on the
//             server from the package price — the client never sets price.
// ---------------------------------------------------------------------------

async function handleCreateBooking(req, res) {
  const user = requireAuth(req);
  const body = await readJsonBody(req);

  const photographerId = cleanString(body.photographerId, 40);
  const photographer = photographerById.get(photographerId);
  if (!photographer) throw notFound('Photographer not found');

  const packageTier = cleanString(body.packageTier || 'Basic', 30);
  const pkg = photographer.packages.find(
    (p) => p.tier.toLowerCase() === packageTier.toLowerCase(),
  );
  if (!pkg) {
    throw badRequest(
      `Unknown package tier: ${packageTier}. Choose Basic, Standard or Premium.`,
    );
  }

  const eventType = cleanString(body.eventType, 60);
  if (!EVENTS.includes(eventType)) {
    throw badRequest(`Event type must be one of: ${EVENTS.join(', ')}`);
  }

  const city = cleanString(body.city || photographer.city, 60);
  if (!CITIES.some((c) => c.name === city)) {
    throw badRequest(`Unknown city: ${city}`);
  }

  // startDate is the contract field; eventDate is accepted as a V2 alias.
  const startDate = parseDateOnly(body.startDate || body.eventDate, 'Event date');
  const today = todayInIndia();
  // Minimum lead time: tomorrow onwards, never same-day or past.
  if (startDate <= today) {
    throw badRequest('Event date must be tomorrow or later — photographers need at least one day\'s notice');
  }
  if (startDate > addDays(today, 730)) {
    throw badRequest('Event date must be within the next two years');
  }

  const days = body.days === undefined ? 1 : Number(body.days);
  if (!Number.isInteger(days) || days < 1 || days > MAX_BOOKING_DAYS) {
    throw badRequest(`Days must be a whole number between 1 and ${MAX_BOOKING_DAYS}`);
  }

  const name = cleanString(body.name || body.customerName || user.name, 80);
  if (name.length < 2) throw badRequest('Name must be at least 2 characters');
  if (body.mobile === undefined || body.mobile === null || body.mobile === '') {
    throw badRequest('Mobile number is required so we can reach you about your booking');
  }
  const mobile = cleanMobile(body.mobile);
  const venue = cleanString(body.venue, 160);
  const notes = cleanString(body.notes, 600);

  // The guard that makes double-booking impossible, even across
  // multi-day ranges and the photographer's pre-booked calendar.
  assertPhotographerAvailable(photographer, startDate, days);

  const totalPrice = pkg.pricePerDay * days;
  const advanceAmount = Math.round(totalPrice * ADVANCE_RATE);
  const now = new Date().toISOString();

  const booking = {
    id: `CM-2026-${db.seq}`,
    userId: user.id,
    photographerId: photographer.id,
    photographerName: photographer.name,
    assignedPhotographer: null,
    assignedPhotographerId: null,
    packageTier: pkg.tier,
    packagePricePerDay: pkg.pricePerDay,
    eventType,
    city,
    startDate,
    days,
    venue,
    notes,
    name,
    mobile,
    totalPrice,
    advanceAmount,
    balanceAmount: totalPrice - advanceAmount,
    advanceDueNow: 0, // ₹0 until a photographer is assigned
    status: 'WAITING_LIST',
    photographerInformed: false,
    cancelReason: null,
    timeline: [
      timelineEntry(
        'WAITING_LIST',
        'Booking received. You are on the waiting list — pay ₹0 now. '
        + 'The 20% advance is due only after a photographer is assigned.',
      ),
    ],
    createdAt: now,
    updatedAt: now,
  };
  db.seq += 1;
  db.bookings.push(booking);
  recordNotification(
    'BOOKING_CREATED',
    `New booking ${booking.id}: ${eventType} in ${city} on ${startDate} `
    + `with ${photographer.name} (${pkg.tier}, ${days} day${days > 1 ? 's' : ''}). `
    + 'Customer added to the waiting list; ₹0 collected.',
    booking.id,
  );
  saveDb();
  logEvent('info', 'booking_created', {
    bookingId: booking.id, photographerId: photographer.id, totalPrice,
  });
  sendJson(res, 201, {
    booking: bookingView(booking),
    message: 'Booking received. Pay ₹0 now — the 20% advance is due only '
      + 'after a photographer is assigned.',
  });
}

function handleMyBookings(req, res) {
  const user = requireAuth(req);
  const bookings = db.bookings
    .filter((b) => b.userId === user.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(bookingView);
  sendJson(res, 200, { bookings });
}

/**
 * GET /api/bookings/search?id=CM-2026-1001
 * Customers can only find their own bookings; the admin can find any.
 * A booking that exists but belongs to someone else is a 404, not a 403,
 * so the endpoint never confirms other customers' booking ids.
 */
function handleSearchBooking(req, res, url) {
  const user = requireAuth(req);
  const id = cleanString(url.searchParams.get('id') || '', 40).toUpperCase();
  if (!id) throw badRequest('Booking id is required, e.g. ?id=CM-2026-1001');
  const booking = db.bookings.find((b) => b.id.toUpperCase() === id);
  if (!booking || (booking.userId !== user.id && user.role !== 'ADMIN')) {
    throw notFound('No booking found with that id');
  }
  sendJson(res, 200, { booking: bookingView(booking) });
}

/**
 * POST /api/bookings/:id/cancel
 * The photographer must have been informed first — this is a product rule,
 * enforced here with HTTP 400, not a UI nicety. Cancelling releases the
 * dates back to the photographer's calendar immediately.
 */
async function handleCancelBooking(req, res, id) {
  const user = requireAuth(req);
  const body = await readJsonBody(req);
  const booking = findBookingOr404(id);
  if (booking.userId !== user.id && user.role !== 'ADMIN') {
    // 404, not 403: booking ids are sequential, so never confirm that
    // someone else's booking exists.
    throw notFound('Booking not found');
  }
  if (body.photographerInformed !== true) {
    throw badRequest(
      'Please confirm the photographer has been informed before cancelling.',
    );
  }
  if (booking.status === 'CANCELLED') {
    throw conflict('This booking is already cancelled');
  }
  if (booking.status === 'COMPLETED') {
    throw conflict('A completed booking cannot be cancelled');
  }
  const reason = cleanString(body.reason, 300);
  booking.status = 'CANCELLED';
  booking.photographerInformed = true;
  booking.cancelReason = reason || null;
  booking.updatedAt = new Date().toISOString();
  booking.timeline.push(timelineEntry(
    'CANCELLED',
    reason
      ? `Booking cancelled after informing the photographer. Reason: ${reason}`
      : 'Booking cancelled after informing the photographer.',
  ));
  recordNotification(
    'BOOKING_CANCELLED',
    `Booking ${booking.id} (${booking.eventType}, ${booking.startDate}) was `
    + 'cancelled after the photographer was informed. Dates released.',
    booking.id,
  );
  saveDb();
  logEvent('info', 'booking_cancelled', { bookingId: booking.id });
  sendJson(res, 200, { booking: bookingView(booking) });
}

// ---------------------------------------------------------------------------
// 14. Route handlers — reviews
//
// Trust rule: only a customer whose booking with this photographer is
// CONFIRMED or COMPLETED may review, and each booking earns exactly one
// review. Seed reviews are marked verifiedBooking for the same reason.
// ---------------------------------------------------------------------------

async function handleCreateReview(req, res, photographerId) {
  const user = requireAuth(req);
  const photographer = photographerById.get(photographerId);
  if (!photographer) throw notFound('Photographer not found');
  const body = await readJsonBody(req);

  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw badRequest('Rating must be a whole number between 1 and 5');
  }
  const comment = requireString(body.comment, 'Comment', 800, 3);
  const eventType = cleanString(body.eventType, 60);
  if (eventType && !EVENTS.includes(eventType)) {
    throw badRequest(`Unknown event type: ${eventType}`);
  }

  const eligibleBookings = db.bookings.filter(
    (b) => b.userId === user.id
      && b.photographerId === photographerId
      && (b.status === 'CONFIRMED' || b.status === 'COMPLETED'),
  );
  if (eligibleBookings.length === 0) {
    throw forbidden(
      'Reviews open after your booking with this photographer is confirmed.',
    );
  }
  const reviewedBookingIds = new Set(
    db.reviews
      .filter((r) => r.photographerId === photographerId && r.userId === user.id)
      .map((r) => r.bookingId),
  );
  const booking = eligibleBookings.find((b) => !reviewedBookingIds.has(b.id));
  if (!booking) {
    throw conflict('You have already reviewed this booking. Thank you!');
  }

  const review = {
    id: `rv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    photographerId,
    bookingId: booking.id,
    userId: user.id,
    authorName: user.name,
    rating,
    eventType: booking.eventType, // verified from the booking itself
    comment,
    verifiedBooking: true,
    createdAt: new Date().toISOString(),
  };
  db.reviews.unshift(review);
  saveDb();
  logEvent('info', 'review_created', {
    photographerId, bookingId: booking.id, rating,
  });
  sendJson(res, 201, { review });
}

// ---------------------------------------------------------------------------
// 15. Route handlers — admin dashboard
//
// Everything under /api/admin requires the ADMIN role (403 otherwise,
// 401 when signed out). Assigning a photographer is the moment money
// becomes due, so it also writes the SNS notification the customer
// would receive by email in the AWS deployment.
// ---------------------------------------------------------------------------

function handleAdminStats(req, res) {
  requireAdmin(req);
  const byStatus = Object.fromEntries(BOOKING_STATUSES.map((s) => [s, 0]));
  const bookingsByCity = {};
  const bookingsByEvent = {};
  const revenueByCity = {};
  const revenueByMonth = {};
  let revenue = 0;
  let advanceDue = 0;

  for (const booking of db.bookings) {
    byStatus[booking.status] = (byStatus[booking.status] || 0) + 1;
    bookingsByCity[booking.city] = (bookingsByCity[booking.city] || 0) + 1;
    bookingsByEvent[booking.eventType] = (bookingsByEvent[booking.eventType] || 0) + 1;
    if (booking.status === 'CONFIRMED' || booking.status === 'COMPLETED') {
      revenue += booking.totalPrice;
      const month = booking.startDate.slice(0, 7); // YYYY-MM
      revenueByMonth[month] = (revenueByMonth[month] || 0) + booking.totalPrice;
      revenueByCity[booking.city] = (revenueByCity[booking.city] || 0) + booking.totalPrice;
    }
    if (booking.status === 'CONFIRMED') advanceDue += booking.advanceAmount;
  }

  const recentBookings = [...db.bookings]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8)
    .map(bookingView);

  sendJson(res, 200, {
    waiting: byStatus.WAITING_LIST,
    confirmed: byStatus.CONFIRMED,
    completed: byStatus.COMPLETED,
    cancelled: byStatus.CANCELLED,
    totalBookings: db.bookings.length,
    totalUsers: db.users.length,
    revenue,
    advanceDue,
    bookingsByStatus: byStatus,
    bookingsByCity,
    bookingsByEvent,
    revenueByCity,
    revenueByMonth,
    recentBookings,
  });
}

function handleAdminBookings(req, res) {
  requireAdmin(req);
  const bookings = [...db.bookings]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(bookingView);
  sendJson(res, 200, { bookings });
}

/**
 * POST /api/admin/bookings/:id/assign { assignedPhotographer }
 * Accepts a photographer id ("ph8") or a display name. Moves the booking
 * WAITING_LIST -> CONFIRMED, makes the 20% advance due, appends to the
 * timeline and records the SNS notification.
 */
async function handleAdminAssign(req, res, id) {
  requireAdmin(req);
  const body = await readJsonBody(req);
  const booking = findBookingOr404(id);
  if (booking.status === 'CONFIRMED') {
    throw conflict('This booking is already confirmed and cannot be reassigned');
  }
  if (booking.status !== 'WAITING_LIST') {
    throw conflict(`A ${booking.status.toLowerCase()} booking cannot be assigned`);
  }

  const requested = cleanString(body.assignedPhotographer, 80);
  // Only a real photographer from the catalogue may be assigned — by id
  // ("ph8") or exact display name; no name means the photographer the
  // customer originally booked. Invented names are rejected so a typo
  // can never confirm a booking to a non-existent person.
  const assigned = requested
    ? photographerById.get(requested)
      || PHOTOGRAPHERS.find(
        (ph) => ph.name.toLowerCase() === requested.toLowerCase(),
      )
    : photographerById.get(booking.photographerId);
  if (!assigned) {
    throw badRequest(`Unknown photographer: ${requested}`);
  }
  // The assigned photographer must actually be free on those dates —
  // assignment can never create a double-booking.
  assertPhotographerAvailable(
    assigned, booking.startDate, booking.days, booking.id,
  );
  const assignedName = assigned.name;

  booking.assignedPhotographer = assignedName;
  booking.assignedPhotographerId = assigned.id;
  booking.status = 'CONFIRMED';
  booking.advanceDueNow = booking.advanceAmount;
  booking.updatedAt = new Date().toISOString();
  booking.timeline.push(timelineEntry(
    'CONFIRMED',
    `${assignedName} has been assigned to your ${booking.eventType}. `
    + `The 20% advance of ₹${booking.advanceAmount.toLocaleString('en-IN')} `
    + 'is now due; the balance is payable before the event.',
  ));
  recordNotification(
    'BOOKING_CONFIRMED',
    `Booking ${booking.id} confirmed: ${assignedName} assigned for `
    + `${booking.eventType} in ${booking.city} on ${booking.startDate}. `
    + `20% advance of ₹${booking.advanceAmount.toLocaleString('en-IN')} is now due.`,
    booking.id,
  );
  saveDb();
  logEvent('info', 'booking_confirmed', {
    bookingId: booking.id, assignedPhotographer: assignedName,
  });
  sendJson(res, 200, { booking: bookingView(booking) });
}

/** POST /api/admin/bookings/:id/complete — mark a confirmed booking done. */
function handleAdminComplete(req, res, id) {
  requireAdmin(req);
  const booking = findBookingOr404(id);
  if (booking.status !== 'CONFIRMED') {
    throw conflict('Only a confirmed booking can be marked completed');
  }
  booking.status = 'COMPLETED';
  booking.updatedAt = new Date().toISOString();
  booking.timeline.push(timelineEntry(
    'COMPLETED',
    'Event completed. Thank you for choosing CaptureMoments — '
    + 'you can now review your photographer.',
  ));
  recordNotification(
    'BOOKING_COMPLETED',
    `Booking ${booking.id} marked completed. Review invitation sent to the customer.`,
    booking.id,
  );
  saveDb();
  logEvent('info', 'booking_completed', { bookingId: booking.id });
  sendJson(res, 200, { booking: bookingView(booking) });
}

function handleAdminNotifications(req, res) {
  requireAdmin(req);
  sendJson(res, 200, { notifications: db.notifications });
}

// ---------------------------------------------------------------------------
// 16. Static file serving (S3 + CloudFront in AWS)
//
// - Locked inside public/: any path escaping it is refused.
// - Correct MIME types, ETag-based revalidation (304s), and cache policy:
//   HTML is always revalidated, CSS/JS/images may cache for an hour.
// - Unknown non-API paths fall back to index.html so the single-page
//   frontend can own its routes; unknown asset-like paths 404 honestly.
// ---------------------------------------------------------------------------

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function serveFile(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
  // HTML/CSS/JS are not fingerprinted, so they must revalidate (ETag
  // makes that a cheap 304) — otherwise a browser could run yesterday's
  // frontend against today's API for up to an hour after an update.
  const cacheControl = ['.html', '.css', '.js', '.mjs'].includes(ext)
    ? 'no-cache'
    : 'public, max-age=3600';

  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl });
    return res.end();
  }
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cacheControl,
    ETag: etag,
    'Last-Modified': stat.mtime.toUTCString(),
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  return stream.pipe(res);
}

function handleStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch (_) {
    throw badRequest('Malformed URL');
  }
  if (/[\u0000-\u001F\u007F]/.test(pathname)) throw badRequest('Malformed URL');
  pathname = pathname.replace(/\\/g, '/'); // Windows separators too
  if (pathname === '/') pathname = '/index.html';

  // Dotfiles and sensitive paths (.env, .git, .hidden, ...) are never
  // served and never fall through to the SPA fallback — honest 404.
  // (path.extname('/.env') is '' in Node, so without this guard a
  // dotfile would look like an extension-less frontend route.)
  const hasDotSegment = pathname.split('/').some(
    (segment) => segment.length > 1 && segment.startsWith('.'),
  );
  if (hasDotSegment) throw notFound('Page not found');

  const resolved = path.resolve(PUBLIC_DIR, `.${pathname}`);
  const insidePublic = resolved === PUBLIC_DIR
    || resolved.startsWith(PUBLIC_DIR + path.sep);
  if (!insidePublic) throw forbidden('Access denied');

  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    // Resolve symlinks too: a link inside public/ must not escape it.
    const realPath = fs.realpathSync(resolved);
    const realPublic = fs.realpathSync(PUBLIC_DIR);
    if (!realPath.startsWith(realPublic + path.sep)) {
      throw forbidden('Access denied');
    }
    return serveFile(req, res, realPath);
  }

  // SPA fallback: extension-less paths are frontend routes.
  const looksLikeAsset = path.extname(pathname) !== '';
  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (!looksLikeAsset && fs.existsSync(indexFile)) {
    return serveFile(req, res, indexFile);
  }
  throw notFound('Page not found');
}

// ---------------------------------------------------------------------------
// 17. Router
//
// Explicit route table — every contract endpoint in one readable place.
// Unknown /api paths return JSON 404; a known path with the wrong method
// returns 405 so API misuse is obvious during development and viva demos.
// ---------------------------------------------------------------------------

const ROUTES = [
  { method: 'GET', pattern: /^\/api\/health$/, handler: handleHealth },
  { method: 'GET', pattern: /^\/api\/meta$/, handler: handleMeta },
  { method: 'GET', pattern: /^\/api\/photographers$/, handler: handleListPhotographers },
  {
    method: 'GET',
    pattern: /^\/api\/photographers\/([\w-]+)$/,
    handler: (req, res, url, m) => handleGetPhotographer(req, res, m[1]),
  },
  {
    method: 'POST',
    pattern: /^\/api\/photographers\/([\w-]+)\/reviews$/,
    handler: (req, res, url, m) => handleCreateReview(req, res, m[1]),
  },
  { method: 'POST', pattern: /^\/api\/auth\/register$/, handler: handleRegister },
  { method: 'POST', pattern: /^\/api\/auth\/login$/, handler: handleLogin },
  { method: 'GET', pattern: /^\/api\/auth\/me$/, handler: handleMe },
  { method: 'POST', pattern: /^\/api\/bookings$/, handler: handleCreateBooking },
  { method: 'GET', pattern: /^\/api\/bookings$/, handler: handleMyBookings },
  { method: 'GET', pattern: /^\/api\/bookings\/search$/, handler: handleSearchBooking },
  {
    method: 'POST',
    pattern: /^\/api\/bookings\/([\w-]+)\/cancel$/,
    handler: (req, res, url, m) => handleCancelBooking(req, res, m[1]),
  },
  { method: 'GET', pattern: /^\/api\/admin\/stats$/, handler: handleAdminStats },
  { method: 'GET', pattern: /^\/api\/admin\/bookings$/, handler: handleAdminBookings },
  {
    method: 'POST',
    pattern: /^\/api\/admin\/bookings\/([\w-]+)\/assign$/,
    handler: (req, res, url, m) => handleAdminAssign(req, res, m[1]),
  },
  {
    method: 'POST',
    pattern: /^\/api\/admin\/bookings\/([\w-]+)\/complete$/,
    handler: (req, res, url, m) => handleAdminComplete(req, res, m[1]),
  },
  { method: 'GET', pattern: /^\/api\/admin\/notifications$/, handler: handleAdminNotifications },
];

async function dispatch(req, res, url) {
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname.startsWith('/api/') || pathname === '/api') {
    let pathMatched = false;
    for (const route of ROUTES) {
      const match = pathname.match(route.pattern);
      if (!match) continue;
      pathMatched = true;
      if (route.method !== req.method) continue;
      await route.handler(req, res, url, match);
      return;
    }
    if (pathMatched) {
      throw new HttpError(405, `Method ${req.method} is not allowed for ${pathname}`);
    }
    throw notFound('API endpoint not found');
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed');
  }
  handleStatic(req, res, url);
}

// ---------------------------------------------------------------------------
// 18. Server bootstrap, graceful errors, graceful shutdown
// ---------------------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const startedAt = performance.now();
  applySecurityHeaders(req, res);
  let routeForLog = req.url;
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    routeForLog = url.pathname;
    await dispatch(req, res, url);
  } catch (err) {
    if (res.headersSent) {
      res.destroy();
    } else if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message });
    } else {
      // Unexpected failure: log the detail, tell the client nothing
      // beyond a friendly, safe message.
      logEvent('error', 'unhandled_error', {
        message: err.message, stack: err.stack, path: routeForLog,
      });
      sendJson(res, 500, { error: 'Something went wrong. Please try again.' });
    }
  } finally {
    logRequest(req, res, startedAt, routeForLog);
  }
});

server.headersTimeout = 15000;
server.requestTimeout = 30000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    logEvent('error', 'port_in_use', {
      port: PORT,
      hint: `Port ${PORT} is busy. Close the other app or set PORT to a free port.`,
    });
  } else {
    logEvent('error', 'server_error', { message: err.message });
  }
  process.exitCode = 1;
});

function shutdown(signal) {
  logEvent('info', 'shutdown_started', { signal });
  server.close(() => {
    logEvent('info', 'shutdown_complete', {});
    process.exit(0);
  });
  // Do not hang forever on keep-alive sockets.
  setTimeout(() => process.exit(0), 5000).unref();
}

if (require.main === module) {
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  server.listen(PORT, HOST, () => {
    logEvent('info', 'server_started', {
      url: `http://localhost:${PORT}`,
      photographers: PHOTOGRAPHERS.length,
      cities: CITIES.length,
      events: EVENTS.length,
      dbFile: DB_FILE,
    });
    console.log(`CaptureMoments V4 running at http://localhost:${PORT}`);
    console.log('First account you register becomes the Admin.');
  });
}

module.exports = { server };
