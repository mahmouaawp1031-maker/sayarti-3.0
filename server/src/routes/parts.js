const express = require('express');
const { getDb } = require('../db/connection');
const { optionalAuth, requireAuth, requireRole } = require('../middleware/auth');
const { safeJsonParse, toNullableInt } = require('../utils/validation');
const { createNotification } = require('../utils/notifications');

const router = express.Router();

// GET /api/parts/categories
router.get('/categories', (_req, res) => {
  const db = getDb();
  const categories = db.prepare(`
    SELECT c.*, COUNT(p.id) AS parts_count
    FROM part_categories c
    LEFT JOIN spare_parts p ON p.category_id = c.id
    GROUP BY c.id
    ORDER BY c.sort_order ASC
  `).all();
  res.json({ categories });
});

// GET /api/parts/saved (Customer saved parts)
router.get('/saved', requireAuth, (req, res) => {
  const db = getDb();
  const saved = db.prepare(`
    SELECT sp.id AS saved_id, sp.notes, sp.created_at AS saved_at,
      p.*, c.slug AS category_slug, c.name_en AS category_name_en, c.name_ar AS category_name_ar,
      (SELECT MIN(o.price_egp) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified') AS lowest_price_egp,
      (SELECT COUNT(*) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND s.verification_status = 'verified') AS verified_offers_count
    FROM saved_parts sp
    JOIN spare_parts p ON p.id = sp.spare_part_id
    JOIN part_categories c ON c.id = p.category_id
    WHERE sp.user_id = ?
    ORDER BY sp.created_at DESC
  `).all(req.user.id).map((p) => ({
    ...p,
    specs: safeJsonParse(p.specs_json, {}),
    price_status: p.lowest_price_egp != null ? 'available' : 'unavailable',
  }));
  res.json({ saved });
});

router.post('/saved', requireAuth, (req, res) => {
  const db = getDb();
  const { spare_part_id, notes = null } = req.body || {};
  if (!spare_part_id) return res.status(400).json({ error: 'spare_part_id required' });
  const part = db.prepare('SELECT id FROM spare_parts WHERE id = ?').get(Number(spare_part_id));
  if (!part) return res.status(404).json({ error: 'Spare part not found' });
  db.prepare(`
    INSERT INTO saved_parts (user_id, spare_part_id, notes) VALUES (?, ?, ?)
    ON CONFLICT(user_id, spare_part_id) DO UPDATE SET notes = excluded.notes
  `).run(req.user.id, Number(spare_part_id), notes);
  res.status(201).json({ saved: true });
});

router.delete('/saved/:partId', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM saved_parts WHERE user_id = ? AND spare_part_id = ?').run(req.user.id, Number(req.params.partId));
  res.json({ deleted: true });
});

// GET /api/parts (search, vehicle compatibility filter, price/condition/stock filters & multi-supplier aggregation)
router.get('/', (req, res) => {
  const db = getDb();
  const {
    q, category, brand_id, model_id, year, engine_id,
    classification, availability, min_price, max_price, sort = 'name',
    page = 1, limit = 40,
  } = req.query;

  const where = [];
  const params = [];

  if (q) {
    const raw = String(q).trim();
    const like = `%${raw.toLowerCase()}%`;
    where.push(`(LOWER(p.name_en) LIKE ? OR p.name_ar LIKE ? OR LOWER(IFNULL(p.oem_number,'')) LIKE ? OR LOWER(IFNULL(p.manufacturer_brand,'')) LIKE ? OR LOWER(IFNULL(p.description_en,'')) LIKE ? OR IFNULL(p.description_ar,'') LIKE ?)`);
    params.push(like, `%${raw}%`, like, like, like, `%${raw}%`);
  }
  if (category) {
    where.push('c.slug = ?');
    params.push(category);
  }
  if (classification && ['original', 'oem', 'aftermarket', 'used'].includes(classification)) {
    where.push('p.classification = ?');
    params.push(classification);
  }
  if (brand_id || model_id || year || engine_id) {
    const cWhere = ['vc.spare_part_id = p.id'];
    if (brand_id) { cWhere.push('vc.brand_id = ?'); params.push(Number(brand_id)); }
    if (model_id) { cWhere.push('(vc.model_id = ? OR vc.model_id IS NULL)'); params.push(Number(model_id)); }
    if (engine_id) { cWhere.push('(vc.engine_id = ? OR vc.engine_id IS NULL)'); params.push(Number(engine_id)); }
    if (year) {
      const y = Number(year);
      cWhere.push('((vc.year_from IS NULL OR vc.year_from <= ?) AND (vc.year_to IS NULL OR vc.year_to >= ?))');
      params.push(y, y);
    }
    where.push(`EXISTS (SELECT 1 FROM part_vehicle_compatibility vc WHERE ${cWhere.join(' AND ')})`);
  }

  const baseSql = `
    SELECT p.*, c.slug AS category_slug, c.name_en AS category_name_en, c.name_ar AS category_name_ar,
      (SELECT COUNT(*) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND s.verification_status = 'verified') AS verified_offers_count,
      (SELECT COUNT(*) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND s.verification_status = 'verified' AND o.stock_status IN ('in_stock','low_stock')) AS in_stock_count,
      (SELECT MIN(o.price_egp) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified') AS lowest_price_egp,
      (SELECT MAX(o.price_egp) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified') AS highest_price_egp,
      (SELECT MAX(o.last_price_update) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND s.verification_status = 'verified') AS last_price_update
    FROM spare_parts p
    JOIN part_categories c ON c.id = p.category_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
  `;

  let wrappedWhere = [];
  const wrapParams = [];
  if (availability === 'in_stock') wrappedWhere.push('in_stock_count > 0');
  if (availability === 'priced_only') wrappedWhere.push('lowest_price_egp IS NOT NULL');
  if (min_price !== undefined && min_price !== '') { wrappedWhere.push('lowest_price_egp >= ?'); wrapParams.push(Number(min_price)); }
  if (max_price !== undefined && max_price !== '') { wrappedWhere.push('lowest_price_egp <= ?'); wrapParams.push(Number(max_price)); }

  const orderMap = {
    price_asc: 'CASE WHEN lowest_price_egp IS NULL THEN 1 ELSE 0 END, lowest_price_egp ASC, name_en ASC',
    price_desc: 'CASE WHEN lowest_price_egp IS NULL THEN 1 ELSE 0 END, lowest_price_egp DESC, name_en ASC',
    updated: 'CASE WHEN last_price_update IS NULL THEN 1 ELSE 0 END, last_price_update DESC, name_en ASC',
    name: 'name_en ASC',
  };
  const orderBy = orderMap[sort] || orderMap.name;
  const lim = Math.min(Math.max(Number(limit) || 40, 1), 200);
  const pg = Math.max(Number(page) || 1, 1);
  const offset = (pg - 1) * lim;

  const wrapClause = wrappedWhere.length ? `WHERE ${wrappedWhere.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM (${baseSql}) sub ${wrapClause}`).get(...params, ...wrapParams).c;
  const rows = db.prepare(`SELECT * FROM (${baseSql}) sub ${wrapClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`).all(...params, ...wrapParams, lim, offset);

  const compatStmt = db.prepare(`
    SELECT b.name_en AS brand_en, b.name_ar AS brand_ar, m.name_en AS model_en, m.name_ar AS model_ar,
           vc.year_from, vc.year_to
    FROM part_vehicle_compatibility vc
    JOIN car_brands b ON b.id = vc.brand_id
    LEFT JOIN car_models m ON m.id = vc.model_id
    WHERE vc.spare_part_id = ?
    LIMIT 6
  `);

  const parts = rows.map((p) => ({
    ...p,
    specs: safeJsonParse(p.specs_json, {}),
    price_status: p.lowest_price_egp != null ? 'available' : 'unavailable',
    compatible_preview: compatStmt.all(p.id),
  }));

  res.json({ parts, total, page: pg, limit: lim, pages: Math.ceil(total / lim) });
});

// GET /api/parts/:id (full specs + compatibility + ALL verified supplier offers for side-by-side comparison)
router.get('/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const part = db.prepare(`
    SELECT p.*, c.slug AS category_slug, c.name_en AS category_name_en, c.name_ar AS category_name_ar
    FROM spare_parts p
    JOIN part_categories c ON c.id = p.category_id
    WHERE p.id = ?
  `).get(Number(req.params.id));

  if (!part) return res.status(404).json({ error: 'Spare part not found', error_ar: 'القطعة غير موجودة' });

  const compatible_vehicles = db.prepare(`
    SELECT vc.*, b.slug AS brand_slug, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar,
           m.name_en AS model_name_en, m.name_ar AS model_name_ar,
           g.code AS generation_code, e.engine_code
    FROM part_vehicle_compatibility vc
    JOIN car_brands b ON b.id = vc.brand_id
    LEFT JOIN car_models m ON m.id = vc.model_id
    LEFT JOIN car_generations g ON g.id = vc.generation_id
    LEFT JOIN car_engines e ON e.id = vc.engine_id
    WHERE vc.spare_part_id = ?
    ORDER BY b.name_en, m.name_en
  `).all(part.id);

  const offers = db.prepare(`
    SELECT o.*,
      s.business_name_en AS supplier_name_en, s.business_name_ar AS supplier_name_ar,
      s.governorate AS supplier_governorate, s.city AS supplier_city,
      s.address_en AS supplier_address_en, s.address_ar AS supplier_address_ar,
      s.latitude AS supplier_latitude, s.longitude AS supplier_longitude,
      s.phone AS supplier_phone, s.whatsapp AS supplier_whatsapp, s.email AS supplier_email,
      s.verification_status AS supplier_verification_status
    FROM supplier_offers o
    JOIN suppliers s ON s.id = o.supplier_id
    WHERE o.spare_part_id = ? AND o.is_active = 1 AND s.verification_status = 'verified'
    ORDER BY CASE WHEN o.price_egp IS NULL THEN 1 ELSE 0 END, o.price_egp ASC, o.last_price_update DESC
  `).all(part.id);

  const priced = offers.filter((o) => o.price_egp !== null).map((o) => o.price_egp);
  const price_comparison = {
    total_verified_offers: offers.length,
    priced_offers_count: priced.length,
    in_stock_offers_count: offers.filter((o) => ['in_stock', 'low_stock'].includes(o.stock_status)).length,
    lowest_price_egp: priced.length ? Math.min(...priced) : null,
    highest_price_egp: priced.length ? Math.max(...priced) : null,
    price_status: priced.length ? 'available' : 'unavailable',
    spread_egp: priced.length >= 2 ? Math.round((Math.max(...priced) - Math.min(...priced)) * 100) / 100 : null,
  };

  let my_pending_offers = [];
  if (
    req.user &&
    req.user.role === 'supplier' &&
    req.user.supplier &&
    req.user.supplier.verification_status !== 'verified'
  ) {
    my_pending_offers = db.prepare(`
      SELECT o.*,
        s.business_name_en AS supplier_name_en, s.business_name_ar AS supplier_name_ar,
        s.verification_status AS supplier_verification_status
      FROM supplier_offers o
      JOIN suppliers s ON s.id = o.supplier_id
      WHERE o.spare_part_id = ? AND o.supplier_id = ? AND o.is_active = 1
      ORDER BY o.updated_at DESC
    `).all(part.id, req.user.supplier.id);
  }

  res.json({
    part: { ...part, specs: safeJsonParse(part.specs_json, {}), price_status: price_comparison.price_status },
    compatible_vehicles,
    offers,
    price_comparison,
    my_pending_offers,
  });
});

// Admin CRUD for spare parts
router.post('/', requireRole('admin'), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.category_id || !b.name_en) return res.status(400).json({ error: 'category_id and name_en required' });
  const r = db.prepare(`
    INSERT INTO spare_parts (category_id, oem_number, manufacturer_brand, name_en, name_ar, classification, description_en, description_ar, specs_json, image_url, warranty_default_en, warranty_default_ar, data_source, source_url, verification_status, last_verified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', date('now'))
  `).run(
    Number(b.category_id), b.oem_number || null, b.manufacturer_brand || null,
    b.name_en, b.name_ar || b.name_en, b.classification || 'oem',
    b.description_en || null, b.description_ar || null,
    JSON.stringify(b.specs || {}), b.image_url || null,
    b.warranty_default_en || null, b.warranty_default_ar || null,
    b.data_source || 'admin_entry', b.source_url || null
  );
  const partId = Number(r.lastInsertRowid);
  if (b.brand_id) {
    db.prepare(`INSERT INTO part_vehicle_compatibility (spare_part_id, brand_id, model_id, year_from, year_to, data_source, verification_status) VALUES (?, ?, ?, ?, ?, ?, 'verified')`)
      .run(partId, Number(b.brand_id), toNullableInt(b.model_id), toNullableInt(b.year_from), toNullableInt(b.year_to), b.data_source || 'admin_entry');
  }
  res.status(201).json({ id: partId });
});

router.delete('/:id', requireRole('admin'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM spare_parts WHERE id = ?').run(Number(req.params.id));
  res.json({ deleted: true });
});

module.exports = router;
