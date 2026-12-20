'use strict';

const crypto = require('node:crypto');
const config = require('./config');
const db = require('./db');
const security = require('./security');
const { now } = require('./clock');

function publicUser(user) { return { id: user.id, name: user.name, email: user.email, role: user.role }; }

function validateIdentity(name, email, password) {
  const errors = {};
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) errors.name = 'Enter a name between 2 and 80 characters.';
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address.';
  if (!security.passwordIsValid(password)) errors.password = 'Use at least 8 characters with a letter and a number.';
  if (Object.keys(errors).length) throw Object.assign(new Error('Check the highlighted fields.'), { status: 422, code: 'VALIDATION_ERROR', fields: errors });
}

async function register(body) {
  validateIdentity(body.name, body.email, body.password);
  const name = body.name.trim();
  const email = body.email.trim().toLowerCase();
  const password = await security.hashPassword(body.password);
  const user = await db.mutate((database) => {
    if (database.users.some((item) => item.email === email)) throw Object.assign(new Error('An account with this email already exists.'), { status: 409, code: 'EMAIL_EXISTS' });
    const allowlist = config.getAdminEmails();
    let role = 'CUSTOMER';
    if (allowlist.length > 0) {
      role = allowlist.includes(email) ? 'ADMIN' : 'CUSTOMER';
    } else if (!database.users.some((item) => item.role === 'ADMIN')) {
      role = 'ADMIN';
    }
    const created = { id: crypto.randomUUID(), name, email, role, passwordSalt: password.salt,
      passwordHash: password.hash, tokenVersion: 0, createdAt: now().toISOString() };
    database.users.push(created);
    return created;
  });
  return { user: publicUser(user), token: security.signToken(user) };
}

async function login(body) {
  if (typeof body.email !== 'string' || body.email.length > 254 || typeof body.password !== 'string' || Buffer.byteLength(body.password, 'utf8') > 256) {
    throw Object.assign(new Error('Email or password is incorrect.'), { status: 401, code: 'LOGIN_FAILED' });
  }
  const email = body.email.trim().toLowerCase();
  const database = await db.read();
  const user = database.users.find((item) => item.email === email);
  // Unknown accounts still spend one scrypt operation so the response stays generic.
  if (!user) {
    await security.hashPassword(body.password);
    throw Object.assign(new Error('Email or password is incorrect.'), { status: 401, code: 'LOGIN_FAILED' });
  }
  const matched = await security.checkPassword(body.password, user.passwordSalt, user.passwordHash);
  if (!matched) throw Object.assign(new Error('Email or password is incorrect.'), { status: 401, code: 'LOGIN_FAILED' });
  const allowlist = config.getAdminEmails();
  let activeUser = user;
  if (allowlist.includes(email) && user.role !== 'ADMIN') {
    activeUser = await db.mutate((store) => {
      const stored = store.users.find((item) => item.id === user.id);
      if (stored && stored.role !== 'ADMIN') {
        stored.role = 'ADMIN';
        stored.promotedAt = now().toISOString();
      }
      return stored || user;
    });
  }
  return { user: publicUser(activeUser), token: security.signToken(activeUser) };
}

async function logout(session) {
  if (!session) return;
  await db.mutate((database) => {
    database.revokedTokens = database.revokedTokens.filter((entry) => entry.expiresAt > now().toISOString());
    database.revokedTokens.push({ jti: session.payload.jti, expiresAt: new Date(session.payload.exp * 1000).toISOString() });
  });
}

async function changePassword(session, body) {
  if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') throw Object.assign(new Error('Check the password fields.'), { status: 422, code: 'VALIDATION_ERROR' });
  if (!security.passwordIsValid(body.newPassword)) throw Object.assign(new Error('Use at least 8 characters with a letter and a number.'), { status: 422, code: 'VALIDATION_ERROR', fields: { newPassword: 'Password does not meet the policy.' } });
  const matched = await security.checkPassword(body.currentPassword, session.user.passwordSalt, session.user.passwordHash);
  if (!matched) throw Object.assign(new Error('Current password is incorrect.'), { status: 403, code: 'PASSWORD_MISMATCH' });
  const newHash = await security.hashPassword(body.newPassword);
  await db.mutate((database) => {
    const user = database.users.find((item) => item.id === session.user.id);
    user.passwordSalt = newHash.salt;
    user.passwordHash = newHash.hash;
    user.tokenVersion += 1;
  });
  return { changed: true };
}

module.exports = { publicUser, register, login, logout, changePassword };
