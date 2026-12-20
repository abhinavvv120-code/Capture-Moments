'use strict';
/**
 * ===========================================================================
 * CaptureMoments Final — backend API + static file server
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
 *   7. Rescheduling a CONFIRMED booking requires photographerInformed:
 *      true (same rule as cancelling); a WAITING_LIST booking may move
 *      freely. New dates must be free for the booked AND assigned
 *      photographer, including admin-blocked dates.
 *   8. Admins may block photographer dates (leave/illness); blocked dates
 *      behave exactly like pre-booked seed dates for availability.
 *
 * Extra endpoints beyond the core contract:
 *   POST   /api/bookings/:id/reschedule        { startDate, days?,
 *                                                photographerInformed? }
 *   GET    /api/bookings/:id/invoice           invoice data (owner/admin)
 *   POST   /api/auth/change-password           { currentPassword,
 *                                                newPassword } -> fresh
 *                                                token; old tokens die
 *   GET    /api/admin/photographers/:id/blocked-dates
 *   POST   /api/admin/photographers/:id/blocked-dates
 *                                              { date | dates[], reason? }
 *   DELETE /api/admin/photographers/:id/blocked-dates/:date
 *
 * Every error response has one shape: { error: "<human message>",
 * code: "<MACHINE_CODE>" }. 429 responses also carry Retry-After.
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
const VERSION = '1.0.0-final';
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
  return {
    users: [], bookings: [], reviews: [], notifications: [],
    blockedDates: [], seq: 1001,
  };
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
    // Admin-blocked photographer dates (leave etc.). Dedupe on load so a
    // hand-edited file cannot create phantom double blocks.
    const seenBlocks = new Set();
    clean.blockedDates = rows('blockedDates').filter((b) => {
      if (!b.photographerId || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return false;
      const key = `${b.photographerId}|${b.date}`;
      if (seenBlocks.has(key)) return false;
      seenBlocks.add(key);
      return true;
    });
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

/**
 * Run a mutation + save as one unit. Handlers mutate the in-memory db
 * then persist; if the disk write fails (full disk, permissions) the
 * in-memory state must roll back too, otherwise memory and disk diverge
 * and a booking the customer was told failed (500) would still block
 * dates until restart. Snapshot is cheap at demo scale (KBs of JSON).
 * Note on concurrency: every handler's check-and-mutate section is
 * fully synchronous (the only await is reading the request body, which
 * happens BEFORE any state is read), and Node runs one handler section
 * at a time, so parallel requests cannot interleave between an
 * availability check and the insert that relies on it. saveDb is also
 * synchronous + atomic-rename. This holds for ONE process; two server
 * processes sharing one db.json would lose updates — that is exactly
 * what RDS transactions (schema.sql) replace in the AWS phase.
 */
function transact(mutator) {
  const snapshot = structuredClone(db);
  try {
    const result = mutator();
    saveDb();
    return result;
  } catch (err) {
    db = snapshot;
    throw err;
  }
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
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(expectedHex)) return false;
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
    // Token version: bumped on password change so every previously
    // issued token for this account stops working immediately.
    tv: user.tokenVersion || 0,
  };
  const body = base64urlEncode(payload);
  const signature = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${signature}`;
}

function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 2048) return null;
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
    const now = Date.now();
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp <= now) return null;
    // A token "issued in the future" or living longer than our TTL was
    // not minted by signToken, even if the signature somehow checks out.
    if (payload.iat !== undefined) {
      if (typeof payload.iat !== 'number' || payload.iat > now + 60000) return null;
      if (payload.exp - payload.iat > TOKEN_TTL_MS + 60000) return null;
    }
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

function bumpBucket(key, limit, now) {
  const entry = authAttempts.get(key);
  if (!entry || now - entry.windowStart >= AUTH_RATE_WINDOW_MS) {
    authAttempts.set(key, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

/**
 * Three buckets, because each stops a different attack:
 *   ip+email  credential stuffing against one account from one place
 *             (the AUTH_RATE_LIMIT contract, default 30/10 min)
 *   email     distributed stuffing against one account from many IPs
 *             (2x the per-IP limit, so a real user on home+phone data
 *             is never locked out by their own retries alone)
 *   ip        password spraying: one IP trying a few passwords against
 *             MANY accounts, rotating emails to dodge the first bucket
 *             (5x, min 50 — far above a shared college NAT's humans
 *             signing in, far below a spraying script)
 */
function authRateLimited(req, email) {
  const ip = clientIp(req);
  const mail = String(email || '').toLowerCase();
  const now = Date.now();
  const limited = [
    bumpBucket(`${ip}|${mail}`, AUTH_RATE_LIMIT, now),
    bumpBucket(`email|${mail}`, AUTH_RATE_LIMIT * 2, now),
    bumpBucket(`ip|${ip}`, Math.max(50, AUTH_RATE_LIMIT * 5), now),
  ];
  return limited.some(Boolean);
}

function rateLimitError() {
  const err = new HttpError(
    429, 'Too many attempts. Please wait a few minutes and try again.',
  );
  err.headers = { 'Retry-After': String(Math.ceil(AUTH_RATE_WINDOW_MS / 1000)) };
  return err;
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

const ERROR_CODES = {
  400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN',
  404: 'NOT_FOUND', 405: 'METHOD_NOT_ALLOWED', 409: 'CONFLICT',
  415: 'UNSUPPORTED_MEDIA_TYPE', 429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.code = ERROR_CODES[status] || 'ERROR';
    this.headers = null; // e.g. Retry-After on 429
  }
}

function badRequest(message) { return new HttpError(400, message); }
function unauthorized(message = 'Sign in required') { return new HttpError(401, message); }
function forbidden(message = 'You do not have access to this') { return new HttpError(403, message); }
function notFound(message = 'Not found') { return new HttpError(404, message); }
function conflict(message) { return new HttpError(409, message); }

/**
 * Sanitise for storage/display: NFC-normalise (so "é" typed two ways is
 * one value), strip ASCII control characters and bidi-override marks
 * (U+202A–202E / U+2066–2069 can visually reorder names in admin UIs —
 * a classic spoofing trick), then truncate by CODE POINT so an emoji at
 * the boundary is never sliced into a lone surrogate. Zero-width joiner
 * is deliberately kept: Indic scripts need it. Stored text is NOT
 * HTML-escaped here — the API returns JSON and the frontend escapes on
 * render; escaping at storage would corrupt legitimate names ("D'Souza")
 * and double-escape in non-HTML consumers (invoice, SNS email).
 */
function cleanString(value, maxLength) {
  if (typeof value !== 'string') return '';
  const cleaned = value.normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069\uFEFF]/g, ' ')
    .trim();
  const points = [...cleaned];
  return points.length > maxLength ? points.slice(0, maxLength).join('') : cleaned;
}

/**
 * Strict variant for user-supplied fields: wrong JSON type or an
 * over-long value is a clear 400, never silent truncation/coercion
 * (fuzzing found days:true -> 1, packageTier:123 -> "Basic" and a
 * 500-char name quietly cut to 80 before this).
 */
function strictString(value, field, maxLength) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw badRequest(`${field} must be text`);
  const cleaned = cleanString(value, maxLength + 1);
  if ([...cleaned].length > maxLength) {
    throw badRequest(`${field} must be at most ${maxLength} characters`);
  }
  return cleaned;
}

function requireString(value, field, maxLength, minLength = 1) {
  const cleaned = strictString(value, field, maxLength);
  if ([...cleaned].length < minLength) {
    throw badRequest(minLength > 1
      ? `${field} must be at least ${minLength} characters`
      : `${field} is required`);
  }
  return cleaned;
}

/** Person names: at least two letters (any script); "!!" / emoji-only no. */
function requirePersonName(value, field = 'Name') {
  const name = requireString(value, field, 80, 2);
  if ((name.match(/\p{L}/gu) || []).length < 2) {
    throw badRequest(`${field} must contain at least two letters`);
  }
  return name;
}

/** Whole JSON numbers only: "3", true, 2.5 and NaN are all rejected. */
function requireWholeNumber(value, field, min, max) {
  if (typeof value !== 'number' || !Number.isInteger(value)
    || value < min || value > max) {
    throw badRequest(`${field} must be a whole number between ${min} and ${max}`);
  }
  return value;
}

const COMMON_PASSWORDS = new Set([
  'password', 'password1', '12345678', '123456789', 'qwerty123',
  'letmein123', 'admin123', 'capturemoments', 'iloveyou', 'football',
]);

/**
 * Password policy: 8–128 characters, not all whitespace, not a
 * top-of-the-list guess, and not the email's local part. Length beats
 * composition rules (NIST SP 800-63B), so no forced symbols/digits.
 */
function requirePassword(value, email = '') {
  if (typeof value !== 'string' || value.length < 8) {
    throw badRequest('Password must be at least 8 characters');
  }
  if (value.length > 128) {
    throw badRequest('Password must be at most 128 characters');
  }
  if (!value.trim()) throw badRequest('Password cannot be only spaces');
  const lower = value.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    throw badRequest('That password is too common. Please choose a less guessable one.');
  }
  const local = String(email).split('@')[0];
  if (local && lower === local) {
    throw badRequest('Password cannot be the same as your email name');
  }
  return value;
}

// Deliberately stricter than "something@something.x": no leading/trailing
// or doubled dots, no empty labels, TLD at least 2 letters. Full RFC 5322
// is neither needed nor desirable for a booking product.
const EMAIL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/;
function requireEmail(value) {
  if (typeof value !== 'string') throw badRequest('Please enter a valid email address');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    throw badRequest('Please enter a valid email address');
  }
  return email;
}

/** Indian mobile: 10 digits starting 6-9, optional +91 / spaces / dashes. */
function cleanMobile(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') {
    throw badRequest('Please enter a valid 10-digit Indian mobile number');
  }
  const digits = value.replace(/[\s-]/g, '').replace(/^(?:\+91|0091|91(?=[6-9]\d{9}$))/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) {
    throw badRequest('Please enter a valid 10-digit Indian mobile number');
  }
  return digits;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function parseDateOnly(value, field) {
  // Exact match on the raw string: "2027-01-01junk" must not truncate
  // into a valid date, and numbers/objects are not dates.
  const text = typeof value === 'string' ? value.trim() : '';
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

/** Lead-time + horizon rule shared by create / reschedule / blocking. */
function requireBookableDate(startDate, field = 'Event date') {
  const today = todayInIndia();
  if (startDate <= today) {
    throw badRequest(`${field} must be tomorrow or later — photographers need at least one day's notice`);
  }
  if (startDate > addDays(today, 730)) {
    throw badRequest(`${field} must be within the next two years`);
  }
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

function blockedDatesFor(photographerId) {
  return db.blockedDates
    .filter((b) => b.photographerId === photographerId)
    .map((b) => b.date)
    .sort();
}

function liveBookedDates(photographer) {
  const dates = new Set(photographer.bookedDates);
  // Admin-blocked dates (leave/illness) block exactly like booked dates,
  // so the public calendar and the booking guard can never disagree.
  for (const d of blockedDatesFor(photographer.id)) dates.add(d);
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

function liveRating(photographer) {
  const extra = db.reviews.filter((r) => r.photographerId === photographer.id);
  if (!extra.length) return photographer.rating;
  const total = photographer.rating * photographer.reviewsCount
    + extra.reduce((sum, r) => sum + r.rating, 0);
  return Math.round((total / (photographer.reviewsCount + extra.length)) * 100) / 100;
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
    rating: liveRating(photographer),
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
    style: photographer.style,
    primaryOccasion: photographer.primaryOccasion,
    primaryOccasionLabel: photographer.primaryOccasionLabel,
    bookedDates: liveBookedDates(photographer),
    blockedDates: blockedDatesFor(photographer.id),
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

/**
 * Advance-missed sweep (taken from the Codex build): a CONFIRMED booking
 * whose 48-hour advance deadline passes unpaid releases its photographer
 * and returns to the waiting list, with an advance-missed notification.
 * Runs lazily before booking reads/writes; no timer needed locally.
 */
function sweepMissedAdvances() {
  const nowMs = Date.now();
  let released = 0;
  for (const booking of db.bookings) {
    if (booking.status !== 'CONFIRMED' || booking.advanceReceived
      || !booking.advanceDueBy || Date.parse(booking.advanceDueBy) > nowMs) continue;
    booking.assignedPhotographer = null;
    booking.assignedPhotographerId = null;
    booking.advanceDueBy = null;
    booking.advanceDueNow = 0;
    booking.status = 'WAITING_LIST';
    booking.updatedAt = new Date().toISOString();
    booking.timeline.push(timelineEntry('WAITING_LIST',
      'Advance deadline passed (48 hours); photographer released and '
      + 'your booking is back on the waiting list. Pay ₹0 until a '
      + 'photographer is assigned again.'));
    recordNotification('ADVANCE_MISSED',
      `Booking ${booking.id}: advance deadline missed; photographer `
      + 'released and booking returned to the waiting list.', booking.id);
    released += 1;
  }
  if (released) saveDb();
  return released;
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
    advanceDueNow: booking.status === 'CONFIRMED' && !booking.advanceReceived ? booking.advanceAmount : 0,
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
  for (const booked of [...photographer.bookedDates, ...blockedDatesFor(photographer.id)]) {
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
    // Exact media type (parameters like ;charset=utf-8 allowed):
    // startsWith would also accept the bogus "application/jsonx".
    const mediaType = contentType.split(';')[0].trim();
    if (mediaType && mediaType !== 'application/json') {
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
  // Role always comes from the database record, never the token claim,
  // and a password change (tokenVersion bump) revokes older tokens.
  if ((payload.tv || 0) !== (user.tokenVersion || 0)) {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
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

  // City/event match case-insensitively ("hyderabad" is not an error),
  // then canonicalise so filters compare against catalogue spelling.
  const cityMatch = city
    ? CITIES.find((c) => c.name.toLowerCase() === city.toLowerCase()) : null;
  if (city && !cityMatch) throw badRequest(`Unknown city: ${city}`);
  const eventMatch = event
    ? EVENTS.find((e) => e.toLowerCase() === event.toLowerCase()) : null;
  if (event && !eventMatch) throw badRequest(`Unknown event type: ${event}`);
  const cityName = cityMatch ? cityMatch.name : '';
  const eventName = eventMatch || '';
  let maxBudget = null;
  if (maxBudgetRaw !== null && maxBudgetRaw !== '') {
    maxBudget = Number(maxBudgetRaw);
    if (!Number.isFinite(maxBudget) || maxBudget < 0 || maxBudget > 10000000) {
      throw badRequest('maxBudget must be a number between 0 and 10000000');
    }
  }
  const SORTS = ['rating', 'priceAsc', 'price_asc', 'priceDesc', 'price_desc', 'reviews'];
  if (!SORTS.includes(sort)) {
    throw badRequest(`Unknown sort: ${sort}. Choose rating, priceAsc, priceDesc or reviews.`);
  }

  // Favourites: accept ids in favOnly itself or in a companion favs param.
  const favOnlyRaw = params.get('favOnly');
  const favsRaw = params.get('favs') || '';
  let favouriteIds = null;
  if (favOnlyRaw !== null && favOnlyRaw !== '' && favOnlyRaw !== 'false') {
    const source = favOnlyRaw === 'true' ? favsRaw : favOnlyRaw;
    favouriteIds = new Set(
      source.split(',').slice(0, 100).map((x) => x.trim()).filter(Boolean),
    );
  }

  let list = [...PHOTOGRAPHERS];
  if (favouriteIds) list = list.filter((p) => favouriteIds.has(p.id));
  if (cityName) list = list.filter((p) => p.city === cityName);
  if (eventName) list = list.filter((p) => p.specialties.includes(eventName));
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
  // Extra fields (role, status, totalPrice, ...) are ignored by design:
  // the server alone decides role and money, never the request body.
  const name = requirePersonName(body.name);
  const email = requireEmail(body.email);
  const password = requirePassword(body.password, email);
  if (authRateLimited(req, email)) throw rateLimitError();
  if (db.users.some((u) => u.email === email)) {
    throw conflict('Email already registered. Please sign in.');
  }
  const user = {
    id: `u-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    name,
    email,
    passwordHash: hashPassword(password),
    role: db.users.length === 0 ? 'ADMIN' : 'CUSTOMER',
    tokenVersion: 0,
    createdAt: new Date().toISOString(),
  };
  transact(() => { db.users.push(user); });
  logEvent('info', 'user_registered', { userId: user.id, role: user.role });
  sendJson(res, 201, { token: signToken(user), user: publicUser(user) });
}

async function handleLogin(req, res) {
  const body = await readJsonBody(req);
  const email = requireEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password) throw badRequest('Password is required');
  if (authRateLimited(req, email)) throw rateLimitError();
  const user = db.users.find((u) => u.email === email);
  // Same message and same scrypt cost either way: never reveal whether
  // the email exists, by wording or by timing. An over-long password
  // can never match (policy caps at 128) but still pays the scrypt
  // cost on a capped input, so it is not a cheap timing oracle either.
  const passwordOk = verifyPassword(
    password.slice(0, 128), user ? user.passwordHash : DUMMY_PASSWORD_HASH,
  ) && password.length <= 128;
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

/**
 * POST /api/auth/change-password { currentPassword, newPassword }
 * Verifies the current password (rate-limited like login), applies the
 * same policy as registration, then bumps tokenVersion so every token
 * issued before the change — including a stolen one — stops working.
 * Returns a fresh token so the current session continues seamlessly.
 */
async function handleChangePassword(req, res) {
  const user = requireAuth(req);
  const body = await readJsonBody(req);
  const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  if (!current) throw badRequest('Current password is required');
  if (authRateLimited(req, user.email)) throw rateLimitError();
  const currentOk = verifyPassword(current.slice(0, 128), user.passwordHash)
    && current.length <= 128;
  if (!currentOk) throw unauthorized('Current password is incorrect');
  const next = requirePassword(body.newPassword, user.email);
  if (next === current) {
    throw badRequest('New password must be different from the current password');
  }
  transact(() => {
    user.passwordHash = hashPassword(next);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  });
  logEvent('info', 'password_changed', { userId: user.id });
  sendJson(res, 200, {
    token: signToken(user),
    user: publicUser(user),
    message: 'Password changed. Other sessions have been signed out.',
  });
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
  sweepMissedAdvances();
  const user = requireAuth(req);
  const body = await readJsonBody(req);

  const photographerId = strictString(body.photographerId, 'Photographer', 40);
  const photographer = photographerById.get(photographerId);
  if (!photographer) throw notFound('Photographer not found');

  const packageTier = strictString(body.packageTier, 'Package tier', 30) || 'Basic';
  const pkg = photographer.packages.find(
    (p) => p.tier.toLowerCase() === packageTier.toLowerCase(),
  );
  if (!pkg) {
    throw badRequest(
      `Unknown package tier: ${packageTier}. Choose Basic, Standard or Premium.`,
    );
  }

  const eventRaw = strictString(body.eventType, 'Event type', 60);
  const eventType = EVENTS.find((e) => e.toLowerCase() === eventRaw.toLowerCase());
  if (!eventType) {
    throw badRequest(`Event type must be one of: ${EVENTS.join(', ')}`);
  }

  const cityRaw = strictString(body.city, 'City', 60) || photographer.city;
  const cityMatch = CITIES.find((c) => c.name.toLowerCase() === cityRaw.toLowerCase());
  if (!cityMatch) throw badRequest(`Unknown city: ${cityRaw}`);
  const city = cityMatch.name;

  // startDate is the contract field; eventDate is accepted as a V2 alias.
  const startDate = parseDateOnly(
    body.startDate !== undefined ? body.startDate : body.eventDate, 'Event date',
  );
  requireBookableDate(startDate);

  const days = body.days === undefined
    ? 1 : requireWholeNumber(body.days, 'Days', 1, MAX_BOOKING_DAYS);

  const nameRaw = body.name !== undefined ? body.name : body.customerName;
  const name = nameRaw === undefined || nameRaw === ''
    ? user.name : requirePersonName(nameRaw);
  if (body.mobile === undefined || body.mobile === null || body.mobile === '') {
    throw badRequest('Mobile number is required so we can reach you about your booking');
  }
  const mobile = cleanMobile(body.mobile);
  const venue = strictString(body.venue, 'Venue', 160);
  const notes = strictString(body.notes, 'Notes', 600);

  // The guard that makes double-booking impossible, even across
  // multi-day ranges and the photographer's pre-booked calendar.
  assertPhotographerAvailable(photographer, startDate, days);

  const totalPrice = pkg.pricePerDay * days;
  const advanceAmount = Math.round(totalPrice * ADVANCE_RATE);
  const now = new Date().toISOString();

  const booking = {
    id: `CM-${new Date().getFullYear()}-${db.seq}`,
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
    advanceDueBy: null, // set on assignment: +48 hours (Codex logic)
    advanceReceived: false,
    rescheduleCount: 0,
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
  transact(() => {
    db.seq += 1;
    db.bookings.push(booking);
    recordNotification(
      'BOOKING_CREATED',
      `New booking ${booking.id}: ${eventType} in ${city} on ${startDate} `
      + `with ${photographer.name} (${pkg.tier}, ${days} day${days > 1 ? 's' : ''}). `
      + 'Customer added to the waiting list; ₹0 collected.',
      booking.id,
    );
  });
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
  sweepMissedAdvances();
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
  const reason = strictString(body.reason, 'Reason', 300);
  transact(() => {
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
  });
  logEvent('info', 'booking_cancelled', { bookingId: booking.id });
  sendJson(res, 200, { booking: bookingView(booking) });
}


/**
 * POST /api/bookings/:id/reschedule
 * Body: { startDate, days?, photographerInformed? }
 * Rules (all server-enforced):
 *   - owner or admin only (404 for anyone else, like cancel/search)
 *   - only WAITING_LIST or CONFIRMED bookings can move
 *   - new start obeys the same lead-time/horizon rule as creation
 *   - CONFIRMED moves require photographerInformed: true, mirroring
 *     cancellation; WAITING_LIST moves need no confirmation (₹0 paid,
 *     nobody assigned yet)
 *   - new range must be free for the booked photographer AND the
 *     assigned photographer (seed calendar + blocked dates + other
 *     bookings), excluding this booking itself
 *   - changing `days` reprices total/advance/balance from the locked
 *     packagePricePerDay; advanceDueNow still follows status
 */
async function handleRescheduleBooking(req, res, id) {
  const user = requireAuth(req);
  const body = await readJsonBody(req);
  const booking = findBookingOr404(id);
  if (booking.userId !== user.id && user.role !== 'ADMIN') {
    throw notFound('Booking not found');
  }
  if (booking.status === 'CANCELLED' || booking.status === 'COMPLETED') {
    throw conflict(`A ${booking.status.toLowerCase()} booking cannot be rescheduled`);
  }
  const startDate = parseDateOnly(
    body.startDate !== undefined ? body.startDate : body.eventDate, 'New event date',
  );
  requireBookableDate(startDate, 'New event date');
  const days = body.days === undefined
    ? booking.days : requireWholeNumber(body.days, 'Days', 1, MAX_BOOKING_DAYS);
  if (startDate === booking.startDate && days === booking.days) {
    throw badRequest('The booking is already on those dates');
  }
  if (booking.status === 'CONFIRMED' && body.photographerInformed !== true) {
    throw badRequest(
      'Please confirm the photographer has been informed before rescheduling a confirmed booking.',
    );
  }
  const booked = photographerById.get(booking.photographerId);
  if (booked) assertPhotographerAvailable(booked, startDate, days, booking.id);
  if (booking.assignedPhotographerId
    && booking.assignedPhotographerId !== booking.photographerId) {
    const assigned = photographerById.get(booking.assignedPhotographerId);
    if (assigned) assertPhotographerAvailable(assigned, startDate, days, booking.id);
  }
  const oldStart = booking.startDate;
  const oldDays = booking.days;
  transact(() => {
    booking.startDate = startDate;
    booking.days = days;
    booking.totalPrice = booking.packagePricePerDay * days;
    booking.advanceAmount = Math.round(booking.totalPrice * ADVANCE_RATE);
    booking.balanceAmount = booking.totalPrice - booking.advanceAmount;
    booking.advanceDueNow = booking.status === 'CONFIRMED' ? booking.advanceAmount : 0;
    booking.rescheduleCount = (booking.rescheduleCount || 0) + 1;
    booking.updatedAt = new Date().toISOString();
    booking.timeline.push(timelineEntry(
      booking.status,
      `Rescheduled from ${oldStart} (${oldDays} day${oldDays > 1 ? 's' : ''}) `
      + `to ${startDate} (${days} day${days > 1 ? 's' : ''}).`
      + (booking.status === 'CONFIRMED'
        ? ` Photographer informed; 20% advance is now ₹${booking.advanceAmount.toLocaleString('en-IN')}.`
        : ' Still on the waiting list — pay ₹0 until a photographer is assigned.'),
    ));
    recordNotification(
      'BOOKING_RESCHEDULED',
      `Booking ${booking.id} rescheduled from ${oldStart} to ${startDate} `
      + `(${days} day${days > 1 ? 's' : ''}). Status: ${booking.status}.`,
      booking.id,
    );
  });
  logEvent('info', 'booking_rescheduled', { bookingId: booking.id, startDate, days });
  sendJson(res, 200, { booking: bookingView(booking) });
}

/**
 * GET /api/bookings/:id/invoice — invoice DATA (frontend renders/prints).
 * Owner or admin only (404 otherwise). Amounts are recomputed from the
 * locked package price so the invoice can never disagree with the
 * booking. No tax is invented: GST is stated as not included, and
 * paymentStatus never claims money was received — this system tracks
 * what is DUE (₹0 waiting, 20% advance confirmed, balance pre-event).
 */
/** POST /api/bookings/:id/advance-paid — simulated advance payment. */
async function handleAdvancePaid(req, res, id) {
  sweepMissedAdvances();
  const user = requireAuth(req);
  await readJsonBody(req).catch(() => ({}));
  const booking = findBookingOr404(id);
  if (booking.userId !== user.id && user.role !== 'ADMIN') throw notFound('Booking not found');
  if (booking.status !== 'CONFIRMED') throw conflict('Advance is due only after a photographer is assigned');
  if (booking.advanceReceived) throw conflict('Advance already recorded for this booking');
  transact(() => {
    booking.advanceReceived = true;
    booking.advanceDueNow = 0;
    booking.updatedAt = new Date().toISOString();
    booking.timeline.push(timelineEntry('CONFIRMED',
      `Advance of ₹${booking.advanceAmount.toLocaleString('en-IN')} received (simulated). `
      + 'Your date is locked; the balance is payable before the event.'));
    recordNotification('ADVANCE_RECEIVED',
      `Booking ${booking.id}: advance received (simulated); date locked.`, booking.id);
  });
  sendJson(res, 200, { booking: bookingView(booking), message: 'Advance recorded (simulated). Your date is locked.' });
}

function handleBookingInvoice(req, res, id) {
  const user = requireAuth(req);
  const booking = findBookingOr404(id);
  if (booking.userId !== user.id && user.role !== 'ADMIN') {
    throw notFound('Booking not found');
  }
  const photographer = photographerById.get(
    booking.assignedPhotographerId || booking.photographerId,
  );
  const paymentStatus = {
    WAITING_LIST: 'NO_PAYMENT_DUE_YET',
    CONFIRMED: 'ADVANCE_DUE',
    COMPLETED: 'EVENT_COMPLETED',
    CANCELLED: 'CANCELLED_NOTHING_DUE',
  }[booking.status];
  sendJson(res, 200, {
    invoice: {
      invoiceNumber: `INV-${booking.id}`,
      bookingId: booking.id,
      issuedAt: new Date().toISOString(),
      status: booking.status,
      paymentStatus,
      seller: { name: 'CaptureMoments', note: 'AWS-Powered Photographer Booking System' },
      customer: { name: booking.name, mobile: booking.mobile },
      photographer: photographer
        ? { id: photographer.id, name: photographer.name, city: photographer.city }
        : { id: booking.photographerId, name: booking.photographerName, city: booking.city },
      event: {
        type: booking.eventType, city: booking.city, venue: booking.venue,
        startDate: booking.startDate,
        endDate: addDays(booking.startDate, booking.days - 1),
        days: booking.days,
      },
      lineItems: [{
        description: `${booking.packageTier} package — ${booking.eventType} photography`,
        quantityDays: booking.days,
        unitPricePerDay: booking.packagePricePerDay,
        amount: booking.totalPrice,
      }],
      currency: 'INR',
      subtotal: booking.totalPrice,
      taxNote: 'GST not included; no tax is charged in this demo invoice.',
      totalPrice: booking.totalPrice,
      advancePercent: 20,
      advanceAmount: booking.advanceAmount,
      balanceAmount: booking.balanceAmount,
      advanceDueNow: booking.status === 'CONFIRMED' && !booking.advanceReceived ? booking.advanceAmount : 0,
      balanceDueNote: booking.status === 'WAITING_LIST'
        ? 'Pay ₹0 now. The 20% advance becomes due only after a photographer is assigned.'
        : 'Balance is payable before the event.',
    },
  });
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

  const rating = requireWholeNumber(body.rating, 'Rating', 1, 5);
  const comment = requireString(body.comment, 'Comment', 800, 3);
  const eventRaw = strictString(body.eventType, 'Event type', 60);
  if (eventRaw && !EVENTS.some((e) => e.toLowerCase() === eventRaw.toLowerCase())) {
    throw badRequest(`Unknown event type: ${eventRaw}`);
  }

  // Eligible only for the photographer who actually shot the event:
  // the assigned photographer (falling back to the booked one if a
  // confirmed booking somehow has no assignee). One booking therefore
  // yields exactly one review, never two.
  const eligibleBookings = db.bookings.filter(
    (b) => b.userId === user.id
      && (b.assignedPhotographerId || b.photographerId) === photographerId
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
  transact(() => { db.reviews.unshift(review); });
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
  sweepMissedAdvances();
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

  const requested = strictString(body.assignedPhotographer, 'Assigned photographer', 80);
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

  transact(() => {
  booking.assignedPhotographer = assignedName;
  booking.assignedPhotographerId = assigned.id;
  booking.status = 'CONFIRMED';
  booking.advanceDueNow = booking.advanceAmount;
  booking.advanceReceived = false;
  booking.advanceDueBy = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  booking.updatedAt = new Date().toISOString();
  booking.timeline.push(timelineEntry(
    'CONFIRMED',
    `${assignedName} has been assigned to your ${booking.eventType}. `
    + `The 20% advance of ₹${booking.advanceAmount.toLocaleString('en-IN')} `
    + 'is now due within 48 hours; the balance is payable before the event. '
    + 'If the advance is missed, the photographer is released.',
  ));
  recordNotification(
    'BOOKING_CONFIRMED',
    `Booking ${booking.id} confirmed: ${assignedName} assigned for `
    + `${booking.eventType} in ${booking.city} on ${booking.startDate}. `
    + `20% advance of ₹${booking.advanceAmount.toLocaleString('en-IN')} is now due.`,
    booking.id,
  );
  });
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
  transact(() => {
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
  });
  logEvent('info', 'booking_completed', { bookingId: booking.id });
  sendJson(res, 200, { booking: bookingView(booking) });
}

function handleAdminNotifications(req, res) {
  requireAdmin(req);
  sendJson(res, 200, { notifications: db.notifications });
}


/**
 * Admin photographer availability (blocked dates = leave / illness /
 * personal days). Blocked dates merge into the public bookedDates and
 * the double-booking guard, so customers simply see the photographer
 * as unavailable. A date that already carries a non-cancelled booking
 * for that photographer cannot be blocked (409) — cancel/reschedule
 * the booking first, so the calendar never contradicts a customer.
 *   GET    /api/admin/photographers/:id/blocked-dates
 *   POST   /api/admin/photographers/:id/blocked-dates
 *          { date: "YYYY-MM-DD", reason? } or { dates: [...], reason? }
 *          (max 31 dates per call; re-blocking is idempotent)
 *   DELETE /api/admin/photographers/:id/blocked-dates/:date
 */
function photographerOr404(id) {
  const photographer = photographerById.get(id);
  if (!photographer) throw notFound('Photographer not found');
  return photographer;
}

function handleAdminListBlocked(req, res, photographerId) {
  requireAdmin(req);
  photographerOr404(photographerId);
  const blockedDates = db.blockedDates
    .filter((b) => b.photographerId === photographerId)
    .sort((a, b) => a.date.localeCompare(b.date));
  sendJson(res, 200, { photographerId, blockedDates });
}

async function handleAdminBlockDates(req, res, photographerId) {
  const admin = requireAdmin(req);
  const photographer = photographerOr404(photographerId);
  const body = await readJsonBody(req);
  const rawDates = body.dates !== undefined ? body.dates : [body.date];
  if (!Array.isArray(rawDates) || rawDates.length === 0 || rawDates.length > 31) {
    throw badRequest('Provide a date, or a dates list of 1 to 31 dates');
  }
  const reason = strictString(body.reason, 'Reason', 200);
  const dates = [...new Set(rawDates.map((d) => parseDateOnly(d, 'Blocked date')))];
  for (const date of dates) requireBookableDate(date, 'Blocked date');
  for (const date of dates) {
    const clash = db.bookings.some((b) => b.status !== 'CANCELLED'
      && (b.photographerId === photographerId
        || b.assignedPhotographerId === photographerId)
      && rangesOverlap(date, 1, b.startDate, b.days));
    if (clash) {
      throw conflict(
        `${photographer.name} already has a booking on ${date}. `
        + 'Cancel or reschedule it before blocking that date.',
      );
    }
  }
  let added = 0;
  transact(() => {
    for (const date of dates) {
      if (db.blockedDates.some(
        (b) => b.photographerId === photographerId && b.date === date,
      )) continue;
      db.blockedDates.push({
        photographerId, date, reason: reason || null,
        createdBy: admin.id, createdAt: new Date().toISOString(),
      });
      added += 1;
    }
  });
  logEvent('info', 'photographer_dates_blocked', { photographerId, added });
  sendJson(res, added > 0 ? 201 : 200, {
    photographerId,
    added,
    blockedDates: db.blockedDates
      .filter((b) => b.photographerId === photographerId)
      .sort((a, b) => a.date.localeCompare(b.date)),
  });
}

function handleAdminUnblockDate(req, res, photographerId, date) {
  requireAdmin(req);
  photographerOr404(photographerId);
  parseDateOnly(date, 'Blocked date');
  const exists = db.blockedDates.some(
    (b) => b.photographerId === photographerId && b.date === date,
  );
  if (!exists) throw notFound('That date is not blocked for this photographer');
  transact(() => {
    db.blockedDates = db.blockedDates.filter(
      (b) => !(b.photographerId === photographerId && b.date === date),
    );
  });
  logEvent('info', 'photographer_date_unblocked', { photographerId, date });
  sendJson(res, 200, {
    photographerId, removed: date, blockedDates: blockedDatesFor(photographerId),
  });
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
  { method: 'POST', pattern: /^\/api\/auth\/change-password$/, handler: handleChangePassword },
  { method: 'GET', pattern: /^\/api\/auth\/me$/, handler: handleMe },
  { method: 'POST', pattern: /^\/api\/bookings$/, handler: handleCreateBooking },
  { method: 'GET', pattern: /^\/api\/bookings$/, handler: handleMyBookings },
  { method: 'GET', pattern: /^\/api\/bookings\/search$/, handler: handleSearchBooking },
  {
    method: 'POST',
    pattern: /^\/api\/bookings\/([\w-]+)\/reschedule$/,
    handler: (req, res, url, m) => handleRescheduleBooking(req, res, m[1]),
  },
  {
    method: 'POST',
    pattern: /^\/api\/bookings\/([\w-]+)\/advance-paid$/,
    handler: (req, res, url, m) => handleAdvancePaid(req, res, m[1]),
  },
  {
    method: 'GET',
    pattern: /^\/api\/bookings\/([\w-]+)\/invoice$/,
    handler: (req, res, url, m) => handleBookingInvoice(req, res, m[1]),
  },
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
  {
    method: 'GET',
    pattern: /^\/api\/admin\/photographers\/([\w-]+)\/blocked-dates$/,
    handler: (req, res, url, m) => handleAdminListBlocked(req, res, m[1]),
  },
  {
    method: 'POST',
    pattern: /^\/api\/admin\/photographers\/([\w-]+)\/blocked-dates$/,
    handler: (req, res, url, m) => handleAdminBlockDates(req, res, m[1]),
  },
  {
    method: 'DELETE',
    pattern: /^\/api\/admin\/photographers\/([\w-]+)\/blocked-dates\/(\d{4}-\d{2}-\d{2})$/,
    handler: (req, res, url, m) => handleAdminUnblockDate(req, res, m[1], m[2]),
  },
];

async function dispatch(req, res, url) {
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  if (pathname.startsWith('/api/') || pathname === '/api') {
    let pathMatched = false;
    for (const route of ROUTES) {
      const match = pathname.match(route.pattern);
      if (!match) continue;
      pathMatched = true;
      const method = req.method === 'HEAD' ? 'GET' : req.method;
      if (route.method !== method) continue;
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
      if (err.headers) {
        for (const [k, v] of Object.entries(err.headers)) res.setHeader(k, v);
      }
      sendJson(res, err.status, { error: err.message, code: err.code });
    } else {
      // Unexpected failure: log the detail, tell the client nothing
      // beyond a friendly, safe message.
      logEvent('error', 'unhandled_error', {
        message: err.message, stack: err.stack, path: routeForLog,
      });
      sendJson(res, 500, {
        error: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR',
      });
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
    console.log(`CaptureMoments Final running at http://localhost:${PORT}`);
    console.log('First account you register becomes the Admin.');
  });
}

module.exports = { server };
