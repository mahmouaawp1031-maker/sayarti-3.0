const { getDb } = require('../db/connection');

function getPlatformStats(db = getDb()) {
  const count = (sql) => db.prepare(sql).get().c;
  return {
    users_total: count('SELECT COUNT(*) AS c FROM users'),
    customers_count: count(`SELECT COUNT(*) AS c FROM users WHERE role = 'customer'`),
    service_centers_users: count(`SELECT COUNT(*) AS c FROM users WHERE role = 'service_center'`),
    suppliers_users: count(`SELECT COUNT(*) AS c FROM users WHERE role = 'supplier'`),
    brands_count: count('SELECT COUNT(*) AS c FROM car_brands'),
    models_count: count('SELECT COUNT(*) AS c FROM car_models'),
    generations_count: count('SELECT COUNT(*) AS c FROM car_generations'),
    engines_count: count('SELECT COUNT(*) AS c FROM car_engines'),
    trims_count: count('SELECT COUNT(*) AS c FROM car_trims'),
    part_categories_count: count('SELECT COUNT(*) AS c FROM part_categories'),
    spare_parts_count: count('SELECT COUNT(*) AS c FROM spare_parts'),
    compatibilities_count: count('SELECT COUNT(*) AS c FROM part_vehicle_compatibility'),
    verified_suppliers_count: count(`SELECT COUNT(*) AS c FROM suppliers WHERE verification_status = 'verified'`),
    pending_suppliers_count: count(`SELECT COUNT(*) AS c FROM suppliers WHERE verification_status = 'pending'`),
    verified_service_centers_count: count(`SELECT COUNT(*) AS c FROM service_centers WHERE verification_status = 'verified'`),
    official_service_centers_count: count('SELECT COUNT(*) AS c FROM official_service_centers'),
    pending_service_centers_count: count(`SELECT COUNT(*) AS c FROM service_centers WHERE verification_status = 'pending'`),
    active_priced_offers_count: count(`
      SELECT COUNT(*) AS c FROM supplier_offers o
      JOIN suppliers s ON s.id = o.supplier_id
      WHERE o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified'
    `),
    parts_with_verified_price_count: count(`
      SELECT COUNT(DISTINCT o.spare_part_id) AS c FROM supplier_offers o
      JOIN suppliers s ON s.id = o.supplier_id
      WHERE o.is_active = 1 AND o.price_egp IS NOT NULL AND s.verification_status = 'verified'
    `),
    maintenance_requests_open: count(`SELECT COUNT(*) AS c FROM maintenance_requests WHERE status NOT IN ('completed', 'cancelled')`),
    maintenance_requests_total: count('SELECT COUNT(*) AS c FROM maintenance_requests'),
    pending_imports_count: count(`SELECT COUNT(*) AS c FROM import_batches WHERE status = 'pending_review'`),
    open_complaints_count: count(`SELECT COUNT(*) AS c FROM complaints WHERE status IN ('open', 'investigating')`),
    active_feeds_count: count('SELECT COUNT(*) AS c FROM supplier_api_feeds WHERE is_active = 1'),
  };
}

function getCoverageReport(db = getDb()) {
  const emptyCategories = db.prepare(`
    SELECT c.id, c.slug, c.name_en, c.name_ar, COUNT(p.id) AS part_count
    FROM part_categories c
    LEFT JOIN spare_parts p ON p.category_id = c.id
    GROUP BY c.id
    ORDER BY c.sort_order ASC
  `).all();

  const enginesMissingSpecs = db.prepare(`
    SELECT e.id, b.name_en AS brand_en, b.name_ar AS brand_ar, e.engine_code, e.name_en,
           (e.displacement_cc IS NULL) AS missing_cc,
           (e.horsepower_hp IS NULL) AS missing_hp,
           (e.torque_nm IS NULL) AS missing_torque,
           (e.oil_viscosity IS NULL) AS missing_oil_spec
    FROM car_engines e
    JOIN car_brands b ON b.id = e.brand_id
    WHERE e.displacement_cc IS NULL OR e.horsepower_hp IS NULL OR e.torque_nm IS NULL OR e.oil_viscosity IS NULL
    ORDER BY b.name_en, e.engine_code
  `).all();

  const trimsMissingSpecs = db.prepare(`
    SELECT
      COUNT(*) AS total_trims,
      SUM(CASE WHEN length_mm IS NULL OR width_mm IS NULL OR height_mm IS NULL THEN 1 ELSE 0 END) AS missing_dimensions,
      SUM(CASE WHEN tire_size_front IS NULL THEN 1 ELSE 0 END) AS missing_tire_size,
      SUM(CASE WHEN battery_spec IS NULL THEN 1 ELSE 0 END) AS missing_battery_spec,
      SUM(CASE WHEN fuel_consumption_l_100km IS NULL THEN 1 ELSE 0 END) AS missing_fuel_consumption,
      SUM(CASE WHEN curb_weight_kg IS NULL THEN 1 ELSE 0 END) AS missing_curb_weight,
      SUM(CASE WHEN airbags_count IS NULL THEN 1 ELSE 0 END) AS missing_airbags
    FROM car_trims
  `).get();

  const partsWithoutPrice = db.prepare(`
    SELECT COUNT(*) AS c
    FROM spare_parts p
    WHERE NOT EXISTS (
      SELECT 1 FROM supplier_offers o
      JOIN suppliers s ON s.id = o.supplier_id
      WHERE o.spare_part_id = p.id
        AND o.is_active = 1
        AND o.price_egp IS NOT NULL
        AND s.verification_status = 'verified'
    )
  `).get().c;

  const partsWithoutImage = db.prepare(`SELECT COUNT(*) AS c FROM spare_parts WHERE image_url IS NULL OR TRIM(image_url) = ''`).get().c;
  const partsWithoutCompatibility = db.prepare(`
    SELECT COUNT(*) AS c FROM spare_parts p
    WHERE NOT EXISTS (SELECT 1 FROM part_vehicle_compatibility v WHERE v.spare_part_id = p.id)
  `).get().c;

  const totalParts = db.prepare('SELECT COUNT(*) AS c FROM spare_parts').get().c;

  return {
    categories_breakdown: emptyCategories,
    empty_categories: emptyCategories.filter((c) => c.part_count === 0),
    trims_missing_summary: trimsMissingSpecs,
    engines_missing_specs_count: enginesMissingSpecs.length,
    engines_missing_specs_sample: enginesMissingSpecs.slice(0, 30),
    spare_parts_total: totalParts,
    parts_without_verified_price: partsWithoutPrice,
    parts_without_image: partsWithoutImage,
    parts_without_vehicle_compatibility: partsWithoutCompatibility,
    notice_en: 'Only verified data is included. Empty categories, missing numeric specs, and unpriced parts are flagged transparently for future CSV/Excel imports or authorized supplier feeds.',
    notice_ar: 'يتم إدراج البيانات الموثقة فقط. يتم إظهار الفئات الفارغة والمواصفات الناقصة والقطع بدون أسعار معتمدة بشفافية تامة لتسهيل استكمالها عبر الاستيراد أو تغذية الموردين.',
  };
}

module.exports = { getPlatformStats, getCoverageReport };
