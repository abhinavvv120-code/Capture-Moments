'use strict';

const crypto = require('node:crypto');
const config = require('./config');
const db = require('./db');
const { now } = require('./clock');

const WINDOW_MS = 60_000;
const buckets = new Map();
const revoked = (database, jti) => database.revokedTokens.some((entry) => entry.jti === jti);
const b64 = (value) => Buffer.from(value).toString('base64url');

function signToken(user, lifetimeSeconds = 7200) {
  const issued = Math.floor(now().getTime() / 1000);
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify({ sub: user.id, role: user.role, ver: user.tokenVersion,
    jti: crypto.randomUUID(), iat: issued, exp: issued + lifetimeSeconds }));
  const content = `${header}.${payload}`;
  return `${content}.${crypto.createHmac('sha256', config.jwtSecret).update(content).digest('base64url')}`;
}

async function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || !payload.sub || !payload.jti || !Number.isInteger(payload.exp)) return null;
    const expected = crypto.createHmac('sha256', config.jwtSecret).update(`${parts[0]}.${parts[1]}`).digest();
    const actual = Buffer.from(parts[2], 'base64url');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected) || payload.exp <= Math.floor(now().getTime() / 1000)) return null;
    const database = await db.read();
    const user = database.users.find((item) => item.id === payload.sub);
    if (!user || user.tokenVersion !== payload.ver || revoked(database, payload.jti)) return null;
    return { user, payload };
  } catch { return null; }
}

function parseCookies(header = '') {
  const result = Object.create(null);
  for (const chunk of header.split(';')) {
    const separator = chunk.indexOf('=');
    if (separator < 1) continue;
    const key = chunk.slice(0, separator).trim();
    if (!/^[A-Za-z0-9_-]+$/.test(key)) continue;
    try { result[key] = decodeURIComponent(chunk.slice(separator + 1).trim()); } catch {}
  }
  return result;
}

function sessionCookie(token, maxAge = 7200, request = null) {
  // Secure only when this request actually arrived over HTTPS (directly or via
  // the Cloudflare tunnel). Forcing Secure on http://localhost made browsers
  // silently drop the cookie, so login looked broken. SameSite=Lax keeps POST
  // CSRF protection while surviving navigation from a shared tunnel link.
  const proto = request?.headers?.['x-forwarded-proto'];
  const viaHttps = (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') || request?.socket?.encrypted === true;
  const secure = viaHttps || (config.secureCookies && viaHttps);
  return `cm_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

async function authenticate(request) {
  const token = parseCookies(request.headers.cookie).cm_session;
  return token ? verifyToken(token) : null;
}

function rateLimit(request, strict = false) {
  const forwarded = request.headers['cf-connecting-ip'] || request.headers['x-forwarded-for'];
  const address = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : request.socket.remoteAddress) || 'unknown';
  const key = `${strict ? 'auth' : 'api'}:${address}`;
  const limit = strict ? 10 : 120;
  const duration = strict ? 15 * 60_000 : WINDOW_MS;
  const timestamp = Date.now();
  const prior = (buckets.get(key) || []).filter((entry) => timestamp - entry < duration);
  if (prior.length >= limit) return { allowed: false, retryAfter: Math.max(1, Math.ceil((duration - (timestamp - prior[0])) / 1000)) };
  prior.push(timestamp);
  buckets.set(key, prior);
  if (buckets.size > 5000) for (const [bucket, hits] of buckets) if (!hits.length || timestamp - hits[hits.length - 1] > duration) buckets.delete(bucket);
  return { allowed: true };
}

function passwordIsValid(password) {
  return typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password) && Buffer.byteLength(password, 'utf8') <= 256;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (error, key) => {
    if (error) reject(error); else resolve({ salt, hash: key.toString('hex') });
  }));
}

async function checkPassword(password, salt, expectedHash) {
  if (typeof password !== 'string' || typeof salt !== 'string' || typeof expectedHash !== 'string') return false;
  const actual = await hashPassword(password, salt);
  const expected = Buffer.from(expectedHash, 'hex');
  const candidate = Buffer.from(actual.hash, 'hex');
  return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate);
}

function securityHeaders(response) {
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.setHeader('X-Frame-Options', 'DENY');
}

function safeObject(value, depth = 0) {
  if (depth > 20) throw Object.assign(new Error('Request nesting is too deep.'), { status: 400, code: 'INVALID_JSON' });
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw Object.assign(new Error('Request contains a disallowed key.'), { status: 400, code: 'INVALID_FIELD' });
      safeObject(value[key], depth + 1);
    }
  }
}

async function readJson(request, maximumBytes = 100 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maximumBytes) throw Object.assign(new Error('Request body is too large.'), { status: 413, code: 'BODY_TOO_LARGE' });
    chunks.push(chunk);
  }
  if (!size) return {};
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Request body must be valid JSON.'), { status: 400, code: 'INVALID_JSON' }); }
  if (!value || Array.isArray(value) || typeof value !== 'object') throw Object.assign(new Error('Request body must be a JSON object.'), { status: 400, code: 'INVALID_JSON' });
  safeObject(value);
  return value;
}

function exactFields(body, allowed) {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) throw Object.assign(new Error('Request has unknown fields.'), { status: 400, code: 'UNKNOWN_FIELDS', fields: unknown });
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function errorResponse(error) {
  const status = Number.isInteger(error.status) ? error.status : 500;
  return { status, body: { error: { code: status === 500 ? 'INTERNAL_ERROR' : (error.code || 'REQUEST_FAILED'),
    message: status === 500 ? 'The request could not be completed.' : error.message,
    fields: error.fields || undefined } } };
}

module.exports = { signToken, verifyToken, parseCookies, sessionCookie, authenticate, rateLimit,
  passwordIsValid, hashPassword, checkPassword, securityHeaders, readJson, exactFields, escapeHTML, errorResponse };
