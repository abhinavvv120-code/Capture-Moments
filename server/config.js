'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DB_FILE = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(DATA_DIR, 'database.json');
const SECRET_FILE = path.join(DATA_DIR, '.runtime-secret');

function readEnvFile(file = path.join(ROOT, '.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || Object.hasOwn(process.env, match[1])) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}

function loadJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 64) return existing;
  } catch {}
  const secret = crypto.randomBytes(48).toString('base64url');
  try {
    fs.writeFileSync(SECRET_FILE, `${secret}\n`, { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const racedSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (racedSecret.length < 64) throw new Error('The saved JWT secret is invalid; remove data/.runtime-secret and restart.');
    return racedSecret;
  }
  return secret;
}

readEnvFile();

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EXTRA_ADMINS = 8;

function parseAdminEmails(single = process.env.ADMIN_EMAIL, list = process.env.ADMIN_EMAILS) {
  const result = new Set();
  const primary = String(single || '').trim().toLowerCase();
  if (primary && EMAIL_PATTERN.test(primary)) result.add(primary);
  const extras = String(list || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry && EMAIL_PATTERN.test(entry));
  const uniqueExtras = [...new Set(extras)].slice(0, MAX_EXTRA_ADMINS);
  for (const email of uniqueExtras) result.add(email);
  return [...result];
}

const config = Object.freeze({
  root: ROOT,
  dataDir: DATA_DIR,
  publicDir: PUBLIC_DIR,
  dbFile: DB_FILE,
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 3000),
  jwtSecret: loadJwtSecret(),
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminEmails: parseAdminEmails(process.env.ADMIN_EMAIL, process.env.ADMIN_EMAILS),
  getAdminEmails: () => parseAdminEmails(process.env.ADMIN_EMAIL, process.env.ADMIN_EMAILS),
  parseAdminEmails,
  secureCookies: process.env.COOKIE_SECURE === 'true',
  version: require(path.join(ROOT, 'package.json')).version
});

module.exports = config;
