const express = require('express');
const { getDb } = require('../db/connection');
const { requireAuth, requireRole } = require('../middleware/auth');
const { toNullableInt, toNullableNumber } = require('../utils/validation');
const { createNotification } = require('../utils/notifications');
const { stageRows } = require('../services/importService');

const router = express.Router();

// --- SUPPLIER PROFILE & OFFERS ---
router.get('/supplier/profile', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id);
  res.json({ profile });
});

router.put('/supplier/profile', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const existing = db.prepare('SELECT latitude, longitude FROM suppliers WHERE user_id = ?').get(req.user.id);
  if (!existing) return res.status(404).json({ error: 'Supplier profile missing', error_ar: 'ملف المورد غير موجود' });

  let nextLat = existing.latitude;
  if (Object.prototype.hasOwnProperty.call(b, 'latitude')) {
    if (b.latitude === '' || b.latitude === null || b.latitude === undefined) {
      nextLat = null;
    } else {
      const parsed = toNullableNumber(b.latitude);
      if (parsed === null || parsed < -90 || parsed > 90) {
        return res.status(400).json({ error: 'Invalid latitude (must be between -90 and 90)', error_ar: 'خط العرض غير صالح (يجب أن يكون بين -90 و 90)' });
      }
      nextLat = parsed;
    }
  }

  let nextLng = existing.longitude;
  if (Object.prototype.hasOwnProperty.call(b, 'longitude')) {
    if (b.longitude === '' || b.longitude === null || b.longitude === undefined) {
      nextLng = null;
    } else {
      const parsed = toNullableNumber(b.longitude);
      if (parsed === null || parsed < -180 || parsed > 180) {
        return res.status(400).json({ error: 'Invalid longitude (must be between -180 and 180)', error_ar: 'خط الطول غير صالح (يجب أن يكون بين -180 و 180)' });
      }
      nextLng = parsed;
    }
  }

  db.prepare(`
    UPDATE suppliers SET
      business_name_en = COALESCE(?, business_name_en),
      business_name_ar = COALESCE(?, business_name_ar),
      governorate = COALESCE(?, governorate),
      city = COALESCE(?, city),
      address_en = COALESCE(?, address_en),
      address_ar = COALESCE(?, address_ar),
      latitude = ?,
      longitude = ?,
      phone = COALESCE(?, phone),
      whatsapp = COALESCE(?, whatsapp),
      website = COALESCE(?, website),
      commercial_reg_no = COALESCE(?, commercial_reg_no),
      tax_card_no = COALESCE(?, tax_card_no),
      updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    b.business_name_en || null, b.business_name_ar || null, b.governorate || null, b.city || null,
    b.address_en || null, b.address_ar || null,
    nextLat, nextLng,
    b.phone || null, b.whatsapp || null,
    b.website || null, b.commercial_reg_no || null, b.tax_card_no || null, req.user.id
  );
  res.json({ profile: db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id) });
});

router.get('/supplier/offers', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id);
  if (!sup) return res.json({ offers: [] });
  const offers = db.prepare(`
    SELECT o.*, p.oem_number, p.name_en AS part_name_en, p.name_ar AS part_name_ar, p.manufacturer_brand,
           c.name_en AS category_name_en, c.name_ar AS category_name_ar
    FROM supplier_offers o
    JOIN spare_parts p ON p.id = o.spare_part_id
    JOIN part_categories c ON c.id = p.category_id
    WHERE o.supplier_id = ?
    ORDER BY o.updated_at DESC
  `).all(sup.id);
  res.json({ offers, supplier_verification_status: sup.verification_status });
});

router.post('/supplier/offers', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id);
  if (!sup) return res.status(404).json({ error: 'Supplier profile missing' });
  const { spare_part_id, condition_type = 'oem', price_egp, stock_status = 'unknown', stock_quantity, warranty_en, warranty_ar, notes_en, notes_ar } = req.body || {};
  if (!spare_part_id) return res.status(400).json({ error: 'spare_part_id required' });
  const part = db.prepare('SELECT id FROM spare_parts WHERE id = ?').get(Number(spare_part_id));
  if (!part) return res.status(404).json({ error: 'Spare part not found' });

  const price = price_egp === '' || price_egp === null || price_egp === undefined ? null : toNullableNumber(price_egp);
  if (price !== null && price < 0) return res.status(400).json({ error: 'Price must be >= 0' });

  db.prepare(`
    INSERT INTO supplier_offers (supplier_id, spare_part_id, condition_type, price_egp, stock_status, stock_quantity, warranty_en, warranty_ar, notes_en, notes_ar, data_source, is_active, last_price_update)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'supplier_dashboard', 1, datetime('now'))
    ON CONFLICT(supplier_id, spare_part_id, condition_type) DO UPDATE SET
      price_egp = excluded.price_egp,
      stock_status = excluded.stock_status,
      stock_quantity = excluded.stock_quantity,
      warranty_en = excluded.warranty_en,
      warranty_ar = excluded.warranty_ar,
      notes_en = excluded.notes_en,
      notes_ar = excluded.notes_ar,
      is_active = 1,
      last_price_update = datetime('now'),
      updated_at = datetime('now')
  `).run(
    sup.id, Number(spare_part_id), condition_type, price, stock_status,
    toNullableInt(stock_quantity), warranty_en || null, warranty_ar || null, notes_en || null, notes_ar || null
  );
  const offer = db.prepare('SELECT * FROM supplier_offers WHERE supplier_id = ? AND spare_part_id = ? AND condition_type = ?')
    .get(sup.id, Number(spare_part_id), condition_type);
  res.status(201).json({ offer });
});

router.patch('/supplier/offers/:id', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT id FROM suppliers WHERE user_id = ?').get(req.user.id);
  const offer = db.prepare('SELECT * FROM supplier_offers WHERE id = ? AND supplier_id = ?').get(Number(req.params.id), sup.id);
  if (!offer) return res.status(404).json({ error: 'Offer not found' });

  const b = req.body || {};
  const hasPrice = Object.prototype.hasOwnProperty.call(b, 'price_egp');
  const price = hasPrice
    ? (b.price_egp === '' || b.price_egp === null ? null : toNullableNumber(b.price_egp))
    : offer.price_egp;
  if (price !== null && price < 0) return res.status(400).json({ error: 'Price must be >= 0' });

  db.prepare(`
    UPDATE supplier_offers SET
      price_egp = ?,
      stock_status = COALESCE(?, stock_status),
      stock_quantity = ?,
      warranty_en = COALESCE(?, warranty_en),
      warranty_ar = COALESCE(?, warranty_ar),
      notes_en = COALESCE(?, notes_en),
      notes_ar = COALESCE(?, notes_ar),
      is_active = COALESCE(?, is_active),
      last_price_update = datetime('now'),
      updated_at = datetime('now')
    WHERE id = ? AND supplier_id = ?
  `).run(
    price, b.stock_status || null,
    Object.prototype.hasOwnProperty.call(b, 'stock_quantity') ? toNullableInt(b.stock_quantity) : offer.stock_quantity,
    b.warranty_en ?? null, b.warranty_ar ?? null, b.notes_en ?? null, b.notes_ar ?? null,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : null,
    offer.id, sup.id
  );
  res.json({ offer: db.prepare('SELECT * FROM supplier_offers WHERE id = ?').get(offer.id) });
});

router.delete('/supplier/offers/:id', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT id FROM suppliers WHERE user_id = ?').get(req.user.id);
  db.prepare('DELETE FROM supplier_offers WHERE id = ? AND supplier_id = ?').run(Number(req.params.id), sup.id);
  res.json({ deleted: true });
});

// Supplier submits new spare part into Admin review staging queue
router.post('/supplier/parts', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id);
  const result = stageRows({
    db,
    uploadedBy: req.user.id,
    targetType: 'spare_parts',
    fileName: `supplier_submission_${sup.id}.json`,
    fileFormat: 'json_feed',
    dataSource: `supplier:${sup.business_name_en}`,
    rows: [req.body || {}],
    actingSupplier: sup,
  });
  res.status(201).json({ staged: true, ...result });
});

// --- CUSTOMER <-> SUPPLIER PART INQUIRIES ---
router.get('/inquiries', requireAuth, (req, res) => {
  const db = getDb();
  let rows = [];
  if (req.user.role === 'customer') {
    rows = db.prepare(`
      SELECT i.*, p.name_en AS part_name_en, p.name_ar AS part_name_ar, p.oem_number,
             s.business_name_en AS supplier_name_en, s.business_name_ar AS supplier_name_ar, s.phone AS supplier_phone
      FROM part_inquiries i
      JOIN spare_parts p ON p.id = i.spare_part_id
      JOIN suppliers s ON s.id = i.supplier_id
      WHERE i.customer_id = ?
      ORDER BY i.created_at DESC
    `).all(req.user.id);
  } else if (req.user.role === 'supplier') {
    const sup = db.prepare('SELECT id FROM suppliers WHERE user_id = ?').get(req.user.id);
    rows = db.prepare(`
      SELECT i.*, p.name_en AS part_name_en, p.name_ar AS part_name_ar, p.oem_number,
             u.full_name AS customer_name, u.phone AS customer_phone
      FROM part_inquiries i
      JOIN spare_parts p ON p.id = i.spare_part_id
      JOIN users u ON u.id = i.customer_id
      WHERE i.supplier_id = ?
      ORDER BY i.created_at DESC
    `).all(sup ? sup.id : -1);
  } else if (req.user.role === 'admin') {
    rows = db.prepare(`
      SELECT i.*, p.name_en AS part_name_en, p.oem_number,
             s.business_name_en AS supplier_name_en, u.full_name AS customer_name
      FROM part_inquiries i
      JOIN spare_parts p ON p.id = i.spare_part_id
      JOIN suppliers s ON s.id = i.supplier_id
      JOIN users u ON u.id = i.customer_id
      ORDER BY i.created_at DESC
    `).all();
  }
  res.json({ inquiries: rows });
});

router.post('/inquiries', requireAuth, (req, res) => {
  const db = getDb();
  const { supplier_id, spare_part_id, offer_id, vehicle_summary, message } = req.body || {};
  if (!supplier_id || !spare_part_id || !message) {
    return res.status(400).json({ error: 'supplier_id, spare_part_id, and message are required' });
  }
  const sup = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(Number(supplier_id));
  if (!sup) return res.status(404).json({ error: 'Supplier not found' });
  const r = db.prepare(`
    INSERT INTO part_inquiries (customer_id, supplier_id, spare_part_id, offer_id, vehicle_summary, message)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.user.id, Number(supplier_id), Number(spare_part_id), toNullableInt(offer_id), vehicle_summary || null, String(message).trim());

  createNotification({
    userId: sup.user_id,
    type: 'part_inquiry',
    titleEn: 'New spare part inquiry',
    titleAr: 'استفسار جديد عن قطعة غيار',
    bodyEn: `${req.user.full_name} asked about a part compatibility/availability.`,
    bodyAr: `أرسل ${req.user.full_name} استفساراً عن توفر أو توافق قطعة غيار.`,
    linkPath: '/dashboard/supplier?tab=inquiries',
  }, db);

  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.patch('/inquiries/:id/reply', requireRole('supplier'), (req, res) => {
  const db = getDb();
  const sup = db.prepare('SELECT id, business_name_en, business_name_ar FROM suppliers WHERE user_id = ?').get(req.user.id);
  const inq = db.prepare('SELECT * FROM part_inquiries WHERE id = ? AND supplier_id = ?').get(Number(req.params.id), sup.id);
  if (!inq) return res.status(404).json({ error: 'Inquiry not found' });
  const { reply } = req.body || {};
  if (!reply) return res.status(400).json({ error: 'Reply message required' });
  db.prepare(`UPDATE part_inquiries SET supplier_reply = ?, status = 'replied', updated_at = datetime('now') WHERE id = ?`).run(String(reply).trim(), inq.id);

  createNotification({
    userId: inq.customer_id,
    type: 'inquiry_reply',
    titleEn: 'Supplier replied to your inquiry',
    titleAr: 'رد المورد على استفسارك',
    bodyEn: `${sup.business_name_en} responded to your spare part inquiry.`,
    bodyAr: `قام ${sup.business_name_ar} بالرد على استفسارك.`,
    linkPath: '/dashboard/customer?tab=inquiries',
  }, db);

  res.json({ updated: true });
});

module.exports = router;
