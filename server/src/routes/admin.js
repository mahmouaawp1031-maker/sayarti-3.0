const express = require('express');
const { getDb } = require('../db/connection');
const { requireAuth, requireRole } = require('../middleware/auth');
const { getPlatformStats, getCoverageReport } = require('../services/coverageService');
const { generateApiKey, sha256 } = require('../utils/security');
const { createNotification } = require('../utils/notifications');
const { toNullableInt } = require('../utils/validation');
const {
  getAdminAiConfigStatus,
  saveStoredAiConfig,
  clearStoredAiConfig,
  runDiagnosis,
} = require('../services/aiDiagnosis');

const router = express.Router();

// Stats & Missing-Data Coverage Report
router.get('/stats', requireRole('admin'), (_req, res) => {
  res.json({ stats: getPlatformStats() });
});

router.get('/coverage', requireRole('admin'), (_req, res) => {
  res.json({ coverage: getCoverageReport() });
});

// Public non-sensitive catalog summary for HomePage verified status bar
router.get('/public-summary', (_req, res) => {
  const s = getPlatformStats();
  res.json({
    brands: s.brands_count,
    models: s.models_count,
    trims: s.trims_count,
    categories: s.part_categories_count,
    spare_parts: s.spare_parts_count,
    verified_suppliers: s.verified_suppliers_count,
    active_priced_offers: s.active_priced_offers_count,
    verified_service_centers: s.verified_service_centers_count,
    official_service_centers: s.official_service_centers_count,
  });
});

// Users Management
router.get('/users', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const users = db.prepare(`
    SELECT id, email, full_name, phone, role, preferred_lang, preferred_theme, is_active, created_at
    FROM users ORDER BY created_at DESC
  `).all();
  res.json({ users });
});

router.patch('/users/:id', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { is_active, role } = req.body || {};
  const id = Number(req.params.id);
  if (id === req.user.id && is_active === false) {
    return res.status(400).json({ error: 'Cannot disable your own admin account' });
  }
  if (is_active !== undefined) db.prepare(`UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?`).run(is_active ? 1 : 0, id);
  if (role && ['customer', 'service_center', 'supplier', 'admin'].includes(role)) {
    db.prepare(`UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?`).run(role, id);
  }
  res.json({ updated: true });
});

// Business Verifications (Service Centers & Suppliers)
router.get('/businesses', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const suppliers = db.prepare(`
    SELECT s.*, u.email AS account_email, u.full_name AS owner_name
    FROM suppliers s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC
  `).all();
  const service_centers = db.prepare(`
    SELECT sc.*, u.email AS account_email, u.full_name AS owner_name
    FROM service_centers sc JOIN users u ON u.id = sc.user_id ORDER BY sc.created_at DESC
  `).all();
  res.json({ suppliers, service_centers });
});

router.patch('/businesses/suppliers/:id/verify', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { status } = req.body || {};
  if (!['verified', 'rejected', 'suspended', 'pending'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(req.params.id));
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });
  db.prepare(`UPDATE suppliers SET verification_status = ?, verified_by = ?, verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .run(status, req.user.id, sup.id);
  createNotification({
    userId: sup.user_id,
    type: 'account_verification',
    titleEn: `Supplier account status: ${status}`,
    titleAr: status === 'verified' ? 'تم توثيق حساب المورد الخاص بك' : `تم تحديث حالة حساب المورد: ${status}`,
    bodyEn: status === 'verified' ? 'Your offers and prices are now live for price comparison.' : `Verification status updated to ${status}.`,
    bodyAr: status === 'verified' ? 'عروضك وأسعارك أصبحت الآن ظاهرة للمستخدمين في مقارنة الأسعار.' : `حالة التوثيق الحالية: ${status}`,
    linkPath: '/dashboard/supplier',
  }, db);
  res.json({ status });
});

router.patch('/businesses/service-centers/:id/verify', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { status } = req.body || {};
  if (!['verified', 'rejected', 'suspended', 'pending'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const sc = db.prepare('SELECT * FROM service_centers WHERE id = ?').get(Number(req.params.id));
  if (!sc) return res.status(404).json({ error: 'Service center not found' });
  db.prepare(`UPDATE service_centers SET verification_status = ?, verified_by = ?, verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`)
    .run(status, req.user.id, sc.id);
  createNotification({
    userId: sc.user_id,
    type: 'account_verification',
    titleEn: `Service center status: ${status}`,
    titleAr: status === 'verified' ? 'تم توثيق مركز الصيانة الخاص بك' : `تم تحديث حالة مركز الصيانة: ${status}`,
    bodyEn: status === 'verified' ? 'Your service center now appears on the live map and receives requests.' : `Verification status updated to ${status}.`,
    bodyAr: status === 'verified' ? 'مركزك يظهر الآن على الخريطة ويمكنه استقبال طلبات الصيانة.' : `حالة التوثيق الحالية: ${status}`,
    linkPath: '/dashboard/service-center',
  }, db);
  res.json({ status });
});

// Price Monitor
router.get('/price-monitor', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const offers = db.prepare(`
    SELECT o.*, p.oem_number, p.name_en AS part_name_en, p.name_ar AS part_name_ar,
           s.business_name_en AS supplier_name_en, s.verification_status AS supplier_status
    FROM supplier_offers o
    JOIN spare_parts p ON p.id = o.spare_part_id
    JOIN suppliers s ON s.id = o.supplier_id
    ORDER BY o.last_price_update DESC
    LIMIT 100
  `).all();
  res.json({ offers });
});

// Complaints
router.get('/complaints', requireAuth, (req, res) => {
  const db = getDb();
  if (req.user.role === 'admin') {
    const complaints = db.prepare(`
      SELECT c.*, u.full_name AS user_name, u.email AS user_email
      FROM complaints c JOIN users u ON u.id = c.user_id ORDER BY c.created_at DESC
    `).all();
    return res.json({ complaints });
  }
  const complaints = db.prepare('SELECT * FROM complaints WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  res.json({ complaints });
});

router.post('/complaints', requireAuth, (req, res) => {
  const db = getDb();
  const { target_type = 'platform', target_id, request_id, subject, details } = req.body || {};
  if (!subject || !details) return res.status(400).json({ error: 'subject and details required' });
  const r = db.prepare(`
    INSERT INTO complaints (user_id, target_type, target_id, request_id, subject, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, target_type, toNullableInt(target_id), toNullableInt(request_id), subject, details);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.patch('/complaints/:id', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { status, admin_response } = req.body || {};
  db.prepare(`
    UPDATE complaints SET status = COALESCE(?, status), admin_response = COALESCE(?, admin_response), updated_at = datetime('now') WHERE id = ?
  `).run(status || null, admin_response || null, Number(req.params.id));
  res.json({ updated: true });
});

// Authorized Supplier API Feed Keys Manager
router.get('/feeds', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const feeds = db.prepare(`
    SELECT f.id, f.supplier_id, f.feed_name, f.source_type, f.endpoint_url, f.api_key_prefix, f.is_active, f.last_sync_at, f.last_sync_status, f.created_at,
           s.business_name_en AS supplier_name_en
    FROM supplier_api_feeds f
    LEFT JOIN suppliers s ON s.id = f.supplier_id
    ORDER BY f.created_at DESC
  `).all();
  res.json({ feeds });
});

router.post('/feeds', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { feed_name, supplier_id, source_type = 'webhook_push', endpoint_url, hmac_secret } = req.body || {};
  if (!feed_name) return res.status(400).json({ error: 'feed_name required' });
  const { raw, prefix, hash } = generateApiKey();
  const r = db.prepare(`
    INSERT INTO supplier_api_feeds (supplier_id, feed_name, source_type, endpoint_url, api_key_hash, api_key_prefix, hmac_secret_hash)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(toNullableInt(supplier_id), feed_name, source_type, endpoint_url || null, hash, prefix, hmac_secret ? sha256(hmac_secret) : null);
  res.status(201).json({ id: Number(r.lastInsertRowid), api_key: raw, api_key_prefix: prefix, note: 'Save this key now — it will not be displayed again.' });
});

router.delete('/feeds/:id', requireRole('admin'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM supplier_api_feeds WHERE id = ?').run(Number(req.params.id));
  res.json({ deleted: true });
});

// Admin-only Server-Side Free Gemini API Key Management (never returns raw key)
router.get('/ai-config', requireRole('admin'), (_req, res) => {
  res.json({ config: getAdminAiConfigStatus() });
});

router.put('/ai-config', requireRole('admin'), (req, res) => {
  const { api_key, model } = req.body || {};
  try {
    const config = saveStoredAiConfig({ apiKey: api_key, model });
    res.json({ saved: true, config });
  } catch (err) {
    res.status(err.status || 400).json({
      error: err.message || 'Invalid AI configuration',
      error_ar: err.error_ar || 'إعدادات الذكاء الاصطناعي غير صالحة',
    });
  }
});

router.delete('/ai-config', requireRole('admin'), (_req, res) => {
  const config = clearStoredAiConfig();
  res.json({ cleared: true, config });
});

router.post('/ai-config/test', requireRole('admin'), async (req, res, next) => {
  try {
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const out = await runDiagnosis({
      vehicleContext: 'Toyota Corolla 2022 1.6L',
      symptoms: lang === 'en'
        ? 'Check engine light on with rough idle at traffic lights'
        : 'لمبة المحرك منورة مع رعشة خفيفة في المحرك عند التوقف',
      dtcCodes: ['P0300'],
      lang,
    });
    res.json({
      ok: out.ai_status === 'completed',
      ai_status: out.ai_status,
      model_used: out.model_used,
      summary: out.ai_result?.summary || null,
      message_en: out.message_en,
      message_ar: out.message_ar,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
