/**
 * ============================================================================
 * CaptureMoments – Express Backend Entry Point
 * ============================================================================
 * AWS EC2 Deployment Mapping:
 *   - Runs on Amazon EC2 (Node.js 20 LTS) behind Nginx / Application Load Balancer.
 *   - Health check endpoint (/api/health) integrates with ALB Target Groups.
 *   - Static files in /public can also be hosted on Amazon S3 + CloudFront CDN.
 *   - Database switches seamlessly between local JSON and Amazon RDS MySQL
 *     via DB_DRIVER environment variable (never hardcode passwords or keys).
 * ============================================================================
 */

require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');

const { initDatabase } = require('./db');
const { hashPassword } = require('./middleware/auth');
const { cloudWatchLogger } = require('./middleware/logger');
const { getAwsArchitectureStatus } = require('./config/aws');

const authRoutes = require('./routes/auth');
const photographerRoutes = require('./routes/photographers');
const bookingRoutes = require('./routes/bookings');
const adminRoutes = require('./routes/admin');

async function seedAdminFromEnvIfConfigured(db) {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  if (!adminEmail || !adminPassword) return;

  const adminCount = await db.countAdmins();
  if (adminCount > 0) return;

  const passwordHash = await hashPassword(adminPassword);
  await db.createUser({
    id: `usr_admin_${Date.now()}`,
    name: 'CaptureMoments Admin',
    email: adminEmail,
    phone: '',
    passwordHash,
    role: 'admin',
    createdAt: new Date().toISOString(),
  });
}

async function createApp(options = {}) {
  const db = await initDatabase(options.jsonDbPath || '');
  await seedAdminFromEnvIfConfigured(db);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(cloudWatchLogger);

  // ALB / EC2 Health Check & AWS Architecture Status
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      app: 'CaptureMoments',
      timestamp: new Date().toISOString(),
      aws: getAwsArchitectureStatus(),
    });
  });

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/photographers', photographerRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve Frontend Static Assets (In AWS production, upload /public to S3 + CloudFront)
  const publicDir = path.join(__dirname, 'public');
  app.use(express.static(publicDir));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(publicDir, 'index.html'));
  });

  // 404 handler for unknown API endpoints
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'ERROR',
        message: err.message,
        path: req.originalUrl,
      })
    );
    res.status(err.status || 500).json({
      error: err.message || 'An unexpected server error occurred.',
    });
  });

  return { app, db };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createApp()
    .then(({ app }) => {
      app.listen(port, () => {
        console.log('');
        console.log('==============================================================');
        console.log('  CaptureMoments – Indian Wedding & Event Photography System');
        console.log(`  Open in your browser:  http://localhost:${port}`);
        console.log(`  Database Driver:       ${(process.env.DB_DRIVER || 'json').toUpperCase()}`);
        console.log('==============================================================');
        console.log('');
      });
    })
    .catch((err) => {
      console.error('Failed to start CaptureMoments server:', err);
      process.exit(1);
    });
}

module.exports = { createApp };
