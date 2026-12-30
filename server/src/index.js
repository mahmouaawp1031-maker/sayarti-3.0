const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { runMigrations, getDb } = require('./db/connection');
const { seedDatabase } = require('./db/seed');

const authRoutes = require('./routes/auth');
const vehicleRoutes = require('./routes/vehicles');
const partRoutes = require('./routes/parts');
const offerRoutes = require('./routes/offers');
const importRoutes = require('./routes/imports');
const webhookRoutes = require('./routes/webhooks');
const serviceCenterRoutes = require('./routes/serviceCenters');
const maintenanceRoutes = require('./routes/maintenance');
const diagnosisRoutes = require('./routes/diagnosis');
const adminRoutes = require('./routes/admin');
const { EGYPT_GOVERNORATES } = require('./utils/validation');

// Ensure schema exists on boot and seed verified baseline data on fresh deployments
runMigrations();
if (process.env.SKIP_AUTO_SEED !== '1') {
  try {
    const db = getDb();
    const brandsCount = db.prepare('SELECT COUNT(*) AS c FROM car_brands').get().c;
    const officialCentersCount = db.prepare('SELECT COUNT(*) AS c FROM official_service_centers').get().c;
    if (brandsCount === 0 || officialCentersCount === 0) {
      seedDatabase(db);
    }
  } catch (err) {
    console.error('[Sayarti 3.0 Auto-Seed Warning]', err);
  }
}

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: false, // allow OpenStreetMap tiles & Google Fonts in built SPA
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true,
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));

// Health & metadata
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'Sayarti 3.0', timestamp: new Date().toISOString() });
});
app.get('/api/meta/governorates', (_req, res) => {
  res.json({ governorates: EGYPT_GOVERNORATES });
});

// Mount API routers
app.use('/api/auth', authRoutes);
app.use('/api/vehicles', vehicleRoutes);
app.use('/api/parts', partRoutes);
app.use('/api', offerRoutes);
app.use('/api/imports', importRoutes);
app.use('/api/feeds', webhookRoutes);
app.use('/api/service-centers', serviceCenterRoutes);
app.use('/api/maintenance', maintenanceRoutes);
app.use('/api/diagnosis', diagnosisRoutes);
app.use('/api/admin', adminRoutes);

// 404 for unknown API paths
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found', error_ar: 'نقطة النهاية غير موجودة' });
});

// Crawler rules & favicon redirect
app.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
    [
      'User-agent: *',
      'Allow: /',
      'Allow: /api/admin/public-summary',
      'Disallow: /api/admin/',
      'Disallow: /api/auth/',
      'Disallow: /dashboard/',
      '',
    ].join('\n')
  );
});

app.get('/favicon.ico', (_req, res) => {
  res.redirect(301, '/favicon.svg');
});

// Serve built React frontend in production
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// Central error handler
app.use((err, _req, res, _next) => {
  console.error('[Sayarti 3.0 Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
    error_ar: 'حدث خطأ داخلي في الخادم',
  });
});

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Sayarti 3.0] Server running on http://localhost:${PORT}`);
});

module.exports = app;
