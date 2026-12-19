/**
 * ============================================================================
 * AUTHENTICATION ROUTES (/api/auth)
 * ============================================================================
 * Supports:
 *   - Customer Signup & Login (bcrypt hashed passwords + JWT)
 *   - First-Time Admin Setup (only permitted when 0 admins exist, or via .env)
 *   - Session verification (/api/auth/me)
 * ============================================================================
 */

const express = require('express');
const { getDb } = require('../db');
const {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
} = require('../middleware/auth');

const router = express.Router();

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    role: user.role,
    createdAt: user.createdAt,
  };
}

router.get('/admin-status', async (req, res, next) => {
  try {
    const db = getDb();
    const adminCount = await db.countAdmins();
    res.json({ hasAdmin: adminCount > 0 });
  } catch (err) {
    next(err);
  }
});

router.post('/setup-admin', async (req, res, next) => {
  try {
    const db = getDb();
    const adminCount = await db.countAdmins();
    if (adminCount > 0) {
      return res.status(403).json({
        error: 'An admin account already exists. Please sign in with your admin credentials.',
      });
    }

    const { name, email, password, phone = '' } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'Please enter the admin name.' });
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid admin email.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
    }

    const existing = await db.findUserByEmail(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'That email is already registered.' });
    }

    const passwordHash = await hashPassword(String(password));
    const user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: String(name).trim(),
      email: cleanEmail,
      phone: String(phone).trim(),
      passwordHash,
      role: 'admin',
      createdAt: new Date().toISOString(),
    };

    await db.createUser(user);
    const token = signToken(user);
    return res.status(201).json({
      message: 'Admin account created successfully.',
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/signup', async (req, res, next) => {
  try {
    const db = getDb();
    const { name, email, phone = '', password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const existing = await db.findUserByEmail(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await hashPassword(String(password));
    const user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: String(name).trim(),
      email: cleanEmail,
      phone: String(phone).trim(),
      passwordHash,
      role: 'customer',
      createdAt: new Date().toISOString(),
    };

    await db.createUser(user);
    const token = signToken(user);
    return res.status(201).json({
      message: 'Welcome to CaptureMoments! Account created.',
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const db = getDb();
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanEmail || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await db.findUserByEmail(cleanEmail);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await verifyPassword(String(password), user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      message: 'Signed in successfully.',
      token,
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const db = getDb();
    const user = await db.findUserById(req.user.sub);
    if (!user) {
      return res.status(404).json({ error: 'Account no longer exists.' });
    }
    const favourites = await db.getUserFavourites(user.id);
    return res.json({
      user: sanitizeUser(user),
      favourites,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
