'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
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
const DB_FILE = process.env.DB_FILE ? path.resolve(process.env.DB_FILE) : path.join(DATA_DIR, 'database.json');

function parseAdminEmails() {
  const emails = new Set();
  for (const value of [process.env.ADMIN_EMAIL || '', process.env.ADMIN_EMAILS || '']) {
    for (const part of value.split(',')) {
      const email = part.trim().toLowerCase();
      if (email) emails.add(email);
    }
  }
  return Object.freeze([...emails]);
}
const adminEmails = parseAdminEmails();

const config = Object.freeze({
  root: ROOT,
  dataDir: DATA_DIR,
  publicDir: PUBLIC_DIR,
  dbFile: DB_FILE,
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 3000),
  jwtSecret: loadJwtSecret(),
  adminEmail: adminEmails[0] || '',
  adminEmails,
  isAdminEmail: (email) => adminEmails.includes(String(email || '').trim().toLowerCase()),
  secureCookies: process.env.COOKIE_SECURE === 'true',
  version: require(path.join(ROOT, 'package.json')).version,
  buildMarker: 'CAPTUREMOMENTS V7 · AWS + intro build · 22 Dec 2026 · photos v2',
  aws: Object.freeze({
    region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1',
    snsTopicArn: process.env.SNS_TOPIC_ARN || '',
    s3AssetBucket: process.env.S3_ASSET_BUCKET || process.env.AWS_S3_BUCKET || '',
    cloudfrontDomain: process.env.CLOUDFRONT_DOMAIN || '',
    databaseConfigured: Boolean(process.env.DATABASE_URL || process.env.RDS_ENDPOINT)
  })
});

module.exports = config;
