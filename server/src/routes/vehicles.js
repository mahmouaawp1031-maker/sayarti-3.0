const express = require('express');
const { getDb } = require('../db/connection');
const { requireRole } = require('../middleware/auth');
const { decodeVinYear, safeJsonParse, toNullableInt, toNullableNumber } = require('../utils/validation');

const router = express.Router();

// GET /api/vehicles/brands
router.get('/brands', (req, res) => {
  const db = getDb();
  const { region, q } = req.query;
  const where = [];
  const params = [];
  if (region) { where.push('b.region = ?'); params.push(region); }
  if (q) {
    where.push('(LOWER(b.name_en) LIKE ? OR b.name_ar LIKE ?)');
    params.push(`%${String(q).toLowerCase()}%`, `%${q}%`);
  }
  const sql = `
    SELECT b.*,
      (SELECT COUNT(*) FROM car_models m WHERE m.brand_id = b.id) AS models_count,
      (SELECT COUNT(*) FROM car_trims t JOIN car_models m ON m.id = t.model_id WHERE m.brand_id = b.id) AS trims_count
    FROM car_brands b
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY b.name_en ASC
  `;
  const brands = db.prepare(sql).all(...params).map((b) => ({
    ...b,
    wmi_prefixes: safeJsonParse(b.wmi_prefixes_json, []),
  }));
  res.json({ brands });
});

// GET /api/vehicles/models
router.get('/models', (req, res) => {
  const db = getDb();
  const { brand_id, brand_slug, body_type, q } = req.query;
  const where = [];
  const params = [];
  if (brand_id) { where.push('m.brand_id = ?'); params.push(Number(brand_id)); }
  if (brand_slug) { where.push('b.slug = ?'); params.push(brand_slug); }
  if (body_type) { where.push('m.body_type = ?'); params.push(body_type); }
  if (q) {
    const like = `%${String(q).toLowerCase()}%`;
    where.push('(LOWER(m.name_en) LIKE ? OR m.name_ar LIKE ? OR LOWER(b.name_en) LIKE ? OR b.name_ar LIKE ?)');
    params.push(like, `%${q}%`, like, `%${q}%`);
  }
  const models = db.prepare(`
    SELECT m.*, b.slug AS brand_slug, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar, b.region,
      (SELECT COUNT(*) FROM car_trims t WHERE t.model_id = m.id) AS trims_count,
      (SELECT MIN(t.year_from) FROM car_trims t WHERE t.model_id = m.id) AS year_min,
      (SELECT MAX(COALESCE(t.year_to, 2027)) FROM car_trims t WHERE t.model_id = m.id) AS year_max
    FROM car_models m
    JOIN car_brands b ON b.id = m.brand_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY b.name_en ASC, m.name_en ASC
  `).all(...params);
  res.json({ models });
});

// GET /api/vehicles/trims (searchable/filterable across whole catalog)
router.get('/trims', (req, res) => {
  const db = getDb();
  const { brand_id, model_id, year, fuel_type, transmission_type, region, body_type, q, page = 1, limit = 50 } = req.query;
  const where = [];
  const params = [];
  if (brand_id) { where.push('m.brand_id = ?'); params.push(Number(brand_id)); }
  if (model_id) { where.push('t.model_id = ?'); params.push(Number(model_id)); }
  if (year) {
    const y = Number(year);
    where.push('t.year_from <= ? AND (t.year_to IS NULL OR t.year_to >= ?)');
    params.push(y, y);
  }
  if (fuel_type) { where.push('e.fuel_type = ?'); params.push(fuel_type); }
  if (transmission_type) { where.push('t.transmission_type = ?'); params.push(transmission_type); }
  if (region) { where.push('b.region = ?'); params.push(region); }
  if (body_type) { where.push('m.body_type = ?'); params.push(body_type); }
  if (q) {
    const like = `%${String(q).toLowerCase()}%`;
    where.push(`(LOWER(b.name_en) LIKE ? OR b.name_ar LIKE ? OR LOWER(m.name_en) LIKE ? OR m.name_ar LIKE ? OR LOWER(t.trim_name_en) LIKE ? OR t.trim_name_ar LIKE ? OR LOWER(IFNULL(g.code,'')) LIKE ? OR LOWER(IFNULL(e.engine_code,'')) LIKE ?)`);
    params.push(like, `%${q}%`, like, `%${q}%`, like, `%${q}%`, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`
    SELECT COUNT(*) AS c
    FROM car_trims t
    JOIN car_models m ON m.id = t.model_id
    JOIN car_brands b ON b.id = m.brand_id
    LEFT JOIN car_generations g ON g.id = t.generation_id
    LEFT JOIN car_engines e ON e.id = t.engine_id
    ${whereSql}
  `).get(...params).c;

  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const pg = Math.max(Number(page) || 1, 1);
  const offset = (pg - 1) * lim;

  const trims = db.prepare(`
    SELECT t.*,
      m.slug AS model_slug, m.name_en AS model_name_en, m.name_ar AS model_name_ar, m.body_type,
      b.id AS brand_id, b.slug AS brand_slug, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar, b.region,
      g.code AS generation_code, g.name_en AS generation_name_en, g.name_ar AS generation_name_ar,
      e.engine_code, e.name_en AS engine_name_en, e.name_ar AS engine_name_ar,
      e.displacement_cc, e.cylinders, e.aspiration, e.fuel_type, e.recommended_octane,
      e.horsepower_hp, e.horsepower_rpm, e.torque_nm, e.torque_rpm
    FROM car_trims t
    JOIN car_models m ON m.id = t.model_id
    JOIN car_brands b ON b.id = m.brand_id
    LEFT JOIN car_generations g ON g.id = t.generation_id
    LEFT JOIN car_engines e ON e.id = t.engine_id
    ${whereSql}
    ORDER BY b.name_en ASC, m.name_en ASC, t.year_from DESC, t.trim_name_en ASC
    LIMIT ? OFFSET ?
  `).all(...params, lim, offset);

  res.json({ trims, total, page: pg, limit: lim, pages: Math.ceil(total / lim) });
});

// GET /api/vehicles/models/:id (full profile + specs + common problems + compatible parts + missing fields)
router.get('/models/:id', (req, res) => {
  const db = getDb();
  const model = db.prepare(`
    SELECT m.*, b.slug AS brand_slug, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar,
           b.region, b.origin_country_en, b.origin_country_ar, b.egypt_authorized_agent_en,
           b.egypt_authorized_agent_ar, b.wmi_prefixes_json
    FROM car_models m
    JOIN car_brands b ON b.id = m.brand_id
    WHERE m.id = ?
  `).get(Number(req.params.id));

  if (!model) return res.status(404).json({ error: 'Vehicle model not found', error_ar: 'الموديل غير موجود' });

  const generations = db.prepare('SELECT * FROM car_generations WHERE model_id = ? ORDER BY year_start DESC').all(model.id);
  const trims = db.prepare(`
    SELECT t.*, g.code AS generation_code, g.name_en AS generation_name_en, g.name_ar AS generation_name_ar,
           e.engine_code, e.name_en AS engine_name_en, e.name_ar AS engine_name_ar,
           e.displacement_cc, e.cylinders, e.aspiration, e.fuel_type, e.recommended_octane,
           e.horsepower_hp, e.horsepower_rpm, e.torque_nm, e.torque_rpm, e.timing_type, e.oil_viscosity, e.oil_capacity_l
    FROM car_trims t
    LEFT JOIN car_generations g ON g.id = t.generation_id
    LEFT JOIN car_engines e ON e.id = t.engine_id
    WHERE t.model_id = ?
    ORDER BY t.year_from DESC, t.trim_name_en ASC
  `).all(model.id);

  const common_problems = db.prepare(`
    SELECT p.*, g.code AS generation_code
    FROM vehicle_common_problems p
    LEFT JOIN car_generations g ON g.id = p.generation_id
    WHERE p.model_id = ?
    ORDER BY p.severity DESC, p.id ASC
  `).all(model.id);

  const compatible_parts = db.prepare(`
    SELECT DISTINCT p.*, c.slug AS category_slug, c.name_en AS category_name_en, c.name_ar AS category_name_ar,
      vc.year_from AS fit_year_from, vc.year_to AS fit_year_to, vc.fitment_notes_en, vc.fitment_notes_ar,
      (SELECT MIN(o.price_egp) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified') AS lowest_price_egp,
      (SELECT COUNT(*) FROM supplier_offers o JOIN suppliers s ON s.id = o.supplier_id
       WHERE o.spare_part_id = p.id AND o.is_active = 1 AND s.verification_status = 'verified') AS verified_offers_count
    FROM part_vehicle_compatibility vc
    JOIN spare_parts p ON p.id = vc.spare_part_id
    JOIN part_categories c ON c.id = p.category_id
    WHERE vc.model_id = ?
    ORDER BY c.sort_order ASC, p.name_en ASC
  `).all(model.id).map((p) => ({
    ...p,
    specs: safeJsonParse(p.specs_json, {}),
    price_status: p.lowest_price_egp != null ? 'available' : 'unavailable',
  }));

  res.json({
    model: { ...model, wmi_prefixes: safeJsonParse(model.wmi_prefixes_json, []) },
    generations,
    trims,
    common_problems,
    compatible_parts,
  });
});

// GET /api/vehicles/vin/:vin (WMI + ISO 3779 10th-char model year decoder)
router.get('/vin/:vin', (req, res) => {
  const db = getDb();
  const vin = String(req.params.vin || '').trim().toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '');
  if (vin.length < 3 || vin.length > 17) {
    return res.status(400).json({ error: 'Enter a valid 3–17 character VIN/WMI (letters I, O, Q are not valid in ISO VINs)', error_ar: 'أدخل رقم شاسيه صحيح (3 إلى 17 خانة بدون I أو O أو Q)' });
  }
  const wmi = vin.slice(0, 3);
  const allBrands = db.prepare('SELECT id, slug, name_en, name_ar, region, wmi_prefixes_json FROM car_brands').all();
  const matchedBrand = allBrands.find((b) => safeJsonParse(b.wmi_prefixes_json, []).includes(wmi)) || null;
  const possibleYears = vin.length >= 10 ? decodeVinYear(vin[9]) : [];
  const models = matchedBrand
    ? db.prepare('SELECT id, slug, name_en, name_ar, body_type FROM car_models WHERE brand_id = ? ORDER BY name_en').all(matchedBrand.id)
    : [];

  res.json({
    vin,
    wmi,
    is_full_vin: vin.length === 17,
    matched_brand: matchedBrand ? { id: matchedBrand.id, slug: matchedBrand.slug, name_en: matchedBrand.name_en, name_ar: matchedBrand.name_ar, region: matchedBrand.region } : null,
    possible_model_years: possibleYears,
    catalog_models: models,
    disclaimer_en: 'Legal/technical WMI & ISO 3779 year decoding only. Exact trim, engine, and part fitment should be confirmed with an authorized dealer or VIN parts catalog.',
    disclaimer_ar: 'فك شفرة قانوني/تقني لبادئة المصنع (WMI) وسنة الموديل وفقاً لمعيار ISO 3779 فقط. لتأكيد الفئة والمحرك الدقيق يُرجى مراجعة الوكيل أو كتالوج الشاسيه.',
  });
});

// --- ADMIN VEHICLE CRUD ---
router.post('/brands', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { slug, name_en, name_ar, origin_country_en, origin_country_ar, region, egypt_authorized_agent_en, egypt_authorized_agent_ar, wmi_prefixes, data_source = 'admin_entry', source_url } = req.body || {};
  if (!slug || !name_en || !name_ar) return res.status(400).json({ error: 'slug, name_en, name_ar required' });
  const r = db.prepare(`
    INSERT INTO car_brands (slug, name_en, name_ar, origin_country_en, origin_country_ar, region, egypt_authorized_agent_en, egypt_authorized_agent_ar, wmi_prefixes_json, data_source, source_url, verification_status, last_verified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', date('now'))
  `).run(slug, name_en, name_ar, origin_country_en || null, origin_country_ar || null, region || null, egypt_authorized_agent_en || null, egypt_authorized_agent_ar || null, JSON.stringify(wmi_prefixes || []), data_source, source_url || null);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.post('/models', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { brand_id, slug, name_en, name_ar, body_type, popularity_tier_egypt = 'common', data_source = 'admin_entry', source_url } = req.body || {};
  if (!brand_id || !slug || !name_en || !name_ar) return res.status(400).json({ error: 'brand_id, slug, name_en, name_ar required' });
  const r = db.prepare(`
    INSERT INTO car_models (brand_id, slug, name_en, name_ar, body_type, popularity_tier_egypt, data_source, source_url, verification_status, last_verified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', date('now'))
  `).run(Number(brand_id), slug, name_en, name_ar, body_type || null, popularity_tier_egypt, data_source, source_url || null);
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.post('/trims', requireRole('admin'), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  if (!b.model_id || !b.trim_name_en || !b.year_from) return res.status(400).json({ error: 'model_id, trim_name_en, year_from required' });
  const r = db.prepare(`
    INSERT INTO car_trims (model_id, generation_id, engine_id, year_from, year_to, trim_name_en, trim_name_ar, transmission_type, transmission_gears, drivetrain, length_mm, width_mm, height_mm, wheelbase_mm, trunk_capacity_l, fuel_tank_l, fuel_consumption_l_100km, tire_size_front, battery_spec, seats, airbags_count, data_source, source_url, verification_status, last_verified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', date('now'))
  `).run(
    Number(b.model_id), toNullableInt(b.generation_id), toNullableInt(b.engine_id),
    Number(b.year_from), toNullableInt(b.year_to), b.trim_name_en, b.trim_name_ar || b.trim_name_en,
    b.transmission_type || null, toNullableInt(b.transmission_gears), b.drivetrain || null,
    toNullableInt(b.length_mm), toNullableInt(b.width_mm), toNullableInt(b.height_mm), toNullableInt(b.wheelbase_mm),
    toNullableInt(b.trunk_capacity_l), toNullableNumber(b.fuel_tank_l), toNullableNumber(b.fuel_consumption_l_100km),
    b.tire_size_front || null, b.battery_spec || null, toNullableInt(b.seats), toNullableInt(b.airbags_count),
    b.data_source || 'admin_entry', b.source_url || null
  );
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.delete('/trims/:id', requireRole('admin'), (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM car_trims WHERE id = ?').run(Number(req.params.id));
  res.json({ deleted: true });
});

module.exports = router;
