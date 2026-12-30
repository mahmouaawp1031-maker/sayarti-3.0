const XLSX = require('xlsx');
const { getDb } = require('../db/connection');
const { toNullableInt, toNullableNumber } = require('../utils/validation');
const { notifyAdmins } = require('../utils/notifications');

const TEMPLATE_SCHEMAS = {
  vehicles: {
    headers: [
      'brand_slug', 'brand_name_en', 'brand_name_ar', 'region',
      'model_slug', 'model_name_en', 'model_name_ar', 'body_type',
      'generation_code', 'generation_name_en', 'generation_name_ar',
      'engine_code', 'engine_name_en', 'engine_name_ar', 'displacement_cc', 'fuel_type', 'horsepower_hp', 'torque_nm',
      'trim_name_en', 'trim_name_ar', 'year_from', 'year_to', 'transmission_type', 'transmission_gears', 'drivetrain',
      'tire_size_front', 'battery_spec', 'length_mm', 'width_mm', 'height_mm', 'trunk_capacity_l', 'fuel_tank_l', 'data_source', 'source_url',
    ],
    sample: [
      'toyota', 'Toyota', 'تويوتا', 'Japanese',
      'yaris', 'Yaris', 'يارس', 'Sedan',
      'XP150', 'Yaris XP150', 'يارس XP150',
      '1NR-FE', '1.3L 4-Cyl Petrol', '1.3 لتر 4 سلندر بنزين', '', 'Petrol', '', '',
      'Active 1.3 CVT', 'أكتيف 1.3 CVT', '2018', '2022', 'CVT', '', 'FWD',
      '', '', '', '', '', '', '', 'Official Dealer Brochure (REPLACE WITH VERIFIED SOURCE)', 'https://example.com',
    ],
  },
  spare_parts: {
    headers: [
      'oem_number', 'manufacturer_brand', 'category_slug', 'name_en', 'name_ar',
      'classification', 'description_en', 'description_ar',
      'compatible_brand_slug', 'compatible_model_slug', 'year_from', 'year_to',
      'fitment_notes_en', 'fitment_notes_ar', 'warranty_en', 'warranty_ar',
      'image_url', 'data_source', 'source_url',
    ],
    sample: [
      'EXAMPLE-OEM-1234', 'Brand Name', 'filters', 'Example Oil Filter', 'فلتر زيت مثال',
      'oem', 'Replace with real catalog description', 'استبدل بوصف الكتالوج الفعلي',
      'toyota', 'corolla', '2019', '2026',
      'Confirm by VIN', 'تأكد برقم الشاسيه', '', '',
      '', 'Manufacturer Parts Catalog (REPLACE)', 'https://example.com',
    ],
  },
  supplier_offers: {
    headers: [
      'supplier_email', 'oem_number', 'condition_type', 'price_egp',
      'stock_status', 'stock_quantity', 'warranty_en', 'warranty_ar', 'notes_en', 'notes_ar', 'data_source',
    ],
    sample: [
      'verified-supplier@example.eg', '90915-YZZN2', 'original', '',
      'in_stock', '10', '6 months', '6 شهور', 'Leave price_egp blank if unverified', 'اترك السعر فارغاً إن لم يكن متاحاً', 'supplier_csv_upload',
    ],
  },
  service_centers: {
    headers: [
      'owner_email', 'name_en', 'name_ar', 'governorate', 'city',
      'address_en', 'address_ar', 'latitude', 'longitude', 'phone', 'whatsapp',
      'working_hours_en', 'working_hours_ar', 'supported_brands', 'services', 'description_en', 'description_ar',
    ],
    sample: [
      'center@example.eg', 'Example Service Center', 'مركز صيانة مثال', 'Cairo', 'Nasr City',
      'Street Address', 'العنوان بالتفصيل', '', '', '', '',
      '9 AM - 9 PM', '9 ص - 9 م', 'toyota,hyundai,nissan', 'periodic_maintenance,diagnostics,brakes', '', '',
    ],
  },
};

function slugify(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generateTemplateBuffer(targetType, format = 'csv') {
  const schema = TEMPLATE_SCHEMAS[targetType];
  if (!schema) throw new Error(`Unsupported template type: ${targetType}`);
  if (format === 'xlsx') {
    const ws = XLSX.utils.aoa_to_sheet([schema.headers, schema.sample]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, targetType);
    return {
      buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }),
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename: `sayarti_${targetType}_template.xlsx`,
    };
  }
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [schema.headers.map(escape).join(','), schema.sample.map(escape).join(',')].join('\r\n');
  return {
    buffer: Buffer.from(csv, 'utf8'),
    mime: 'text/csv; charset=utf-8',
    filename: `sayarti_${targetType}_template.csv`,
  };
}

function parseUploadedFile(buffer, originalName) {
  const ext = String(originalName || '').toLowerCase().split('.').pop();
  const wb = XLSX.read(buffer, { type: 'buffer', codepage: 65001 });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { rows: [], format: ext || 'unknown' };
  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  return { rows, format: ext === 'xlsx' || ext === 'xls' ? ext : 'csv' };
}

function cleanRowKeys(row) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) {
    const key = String(k).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, '_');
    out[key] = typeof v === 'string' ? v.trim() : v;
  }
  return out;
}

function validateAndNormalizeRow(targetType, raw, ctx) {
  const { db, seenKeys, defaultDataSource, defaultSourceUrl, actingSupplier } = ctx;
  const r = cleanRowKeys(raw);
  const errors = [];
  const missing = [];
  let duplicateRef = null;
  let normalized = {};

  if (targetType === 'vehicles') {
    const brandNameEn = r.brand_name_en || r.brand_en || '';
    const brandNameAr = r.brand_name_ar || r.brand_ar || brandNameEn;
    const brandSlug = slugify(r.brand_slug || brandNameEn);
    const modelNameEn = r.model_name_en || r.model_en || '';
    const modelNameAr = r.model_name_ar || r.model_ar || modelNameEn;
    const modelSlug = slugify(r.model_slug || modelNameEn);
    const trimEn = r.trim_name_en || r.trim_en || '';
    const trimAr = r.trim_name_ar || r.trim_ar || trimEn;
    const yearFrom = toNullableInt(r.year_from);
    const yearTo = toNullableInt(r.year_to);
    const genCode = String(r.generation_code || 'STD').trim() || 'STD';

    if (!brandSlug || !brandNameEn) errors.push('Missing brand_slug or brand_name_en');
    if (!modelSlug || !modelNameEn) errors.push('Missing model_slug or model_name_en');
    if (!trimEn) errors.push('Missing trim_name_en');
    if (!yearFrom || yearFrom < 1960 || yearFrom > 2035) errors.push('Invalid or missing year_from');
    if (yearTo !== null && yearTo < yearFrom) errors.push('year_to must be >= year_from');

    const cc = toNullableInt(r.displacement_cc);
    const hp = toNullableInt(r.horsepower_hp);
    const nm = toNullableInt(r.torque_nm);
    if (!cc) missing.push('displacement_cc');
    if (!hp) missing.push('horsepower_hp');
    if (!nm) missing.push('torque_nm');
    if (!r.tire_size_front) missing.push('tire_size_front');
    if (!r.battery_spec) missing.push('battery_spec');
    if (!r.length_mm) missing.push('length_mm');

    const batchKey = `veh:${brandSlug}:${modelSlug}:${genCode}:${trimEn.toLowerCase()}:${yearFrom}`;
    if (errors.length === 0) {
      if (seenKeys.has(batchKey)) {
        duplicateRef = `intra-batch:${batchKey}`;
      } else {
        seenKeys.add(batchKey);
        const existing = db.prepare(`
          SELECT t.id FROM car_trims t
          JOIN car_models m ON m.id = t.model_id
          JOIN car_brands b ON b.id = m.brand_id
          LEFT JOIN car_generations g ON g.id = t.generation_id
          WHERE b.slug = ? AND m.slug = ? AND IFNULL(g.code, 'STD') = ? AND LOWER(t.trim_name_en) = LOWER(?) AND t.year_from = ?
        `).get(brandSlug, modelSlug, genCode, trimEn, yearFrom);
        if (existing) duplicateRef = `car_trims:${existing.id}`;
      }
    }

    normalized = {
      brand_slug: brandSlug, brand_name_en: brandNameEn, brand_name_ar: brandNameAr, region: r.region || null,
      model_slug: modelSlug, model_name_en: modelNameEn, model_name_ar: modelNameAr, body_type: r.body_type || null,
      generation_code: genCode, generation_name_en: r.generation_name_en || genCode, generation_name_ar: r.generation_name_ar || genCode,
      engine_code: r.engine_code || null, engine_name_en: r.engine_name_en || r.engine_code || null, engine_name_ar: r.engine_name_ar || r.engine_name_en || r.engine_code || null,
      displacement_cc: cc, fuel_type: r.fuel_type || 'Petrol', horsepower_hp: hp, torque_nm: nm,
      trim_name_en: trimEn, trim_name_ar: trimAr, year_from: yearFrom, year_to: yearTo,
      transmission_type: r.transmission_type || null, transmission_gears: toNullableInt(r.transmission_gears), drivetrain: r.drivetrain || null,
      tire_size_front: r.tire_size_front || null, battery_spec: r.battery_spec || null,
      length_mm: toNullableInt(r.length_mm), width_mm: toNullableInt(r.width_mm), height_mm: toNullableInt(r.height_mm),
      trunk_capacity_l: toNullableInt(r.trunk_capacity_l), fuel_tank_l: toNullableNumber(r.fuel_tank_l),
      data_source: r.data_source || defaultDataSource || 'csv_import',
      source_url: r.source_url || defaultSourceUrl || null,
    };
  }

  else if (targetType === 'spare_parts') {
    const oem = String(r.oem_number || '').trim();
    const mfg = String(r.manufacturer_brand || '').trim();
    const catSlug = slugify(r.category_slug || r.category || '');
    const nameEn = String(r.name_en || '').trim();
    const nameAr = String(r.name_ar || nameEn).trim();
    const cls = String(r.classification || 'oem').toLowerCase();

    if (!nameEn) errors.push('Missing name_en');
    if (!catSlug) errors.push('Missing category_slug');
    else if (!db.prepare('SELECT id FROM part_categories WHERE slug = ?').get(catSlug)) {
      errors.push(`Unknown category_slug: ${catSlug}`);
    }
    if (!['original', 'oem', 'aftermarket', 'used'].includes(cls)) {
      errors.push(`Invalid classification: ${cls}`);
    }
    if (!oem) missing.push('oem_number');
    if (!r.name_ar) missing.push('name_ar');
    if (!r.description_en) missing.push('description_en');
    if (!r.image_url) missing.push('image_url');
    if (!r.compatible_brand_slug) missing.push('compatible_brand_slug');

    const batchKey = `part:${oem.toLowerCase()}:${mfg.toLowerCase()}:${nameEn.toLowerCase()}`;
    if (errors.length === 0 && oem) {
      const oemBatchKey = `part-oem:${oem.toLowerCase()}:${mfg.toLowerCase()}`;
      if (seenKeys.has(oemBatchKey)) {
        duplicateRef = `intra-batch:${oemBatchKey}`;
      } else {
        seenKeys.add(oemBatchKey);
        const existing = db.prepare(`SELECT id FROM spare_parts WHERE LOWER(oem_number) = LOWER(?) AND LOWER(IFNULL(manufacturer_brand, '')) = LOWER(?)`).get(oem, mfg);
        if (existing) duplicateRef = `spare_parts:${existing.id}`;
      }
    } else if (errors.length === 0 && seenKeys.has(batchKey)) {
      duplicateRef = `intra-batch:${batchKey}`;
    } else {
      seenKeys.add(batchKey);
    }

    normalized = {
      oem_number: oem || null, manufacturer_brand: mfg || null, category_slug: catSlug,
      name_en: nameEn, name_ar: nameAr, classification: cls,
      description_en: r.description_en || null, description_ar: r.description_ar || null,
      compatible_brand_slug: slugify(r.compatible_brand_slug || ''),
      compatible_model_slug: slugify(r.compatible_model_slug || ''),
      year_from: toNullableInt(r.year_from), year_to: toNullableInt(r.year_to),
      fitment_notes_en: r.fitment_notes_en || null, fitment_notes_ar: r.fitment_notes_ar || null,
      warranty_en: r.warranty_en || null, warranty_ar: r.warranty_ar || null,
      image_url: r.image_url || null,
      data_source: r.data_source || defaultDataSource || 'csv_import',
      source_url: r.source_url || defaultSourceUrl || null,
    };
  }

  else if (targetType === 'supplier_offers') {
    const oem = String(r.oem_number || '').trim();
    const cond = String(r.condition_type || 'oem').toLowerCase();
    const stock = String(r.stock_status || 'unknown').toLowerCase();
    const priceRaw = r.price_egp;
    const price = priceRaw === '' || priceRaw === null || priceRaw === undefined ? null : Number(priceRaw);
    const qty = toNullableInt(r.stock_quantity);

    let supplier = actingSupplier || null;
    if (!supplier && r.supplier_email) {
      supplier = db.prepare(`
        SELECT s.* FROM suppliers s JOIN users u ON u.id = s.user_id WHERE LOWER(u.email) = LOWER(?)
      `).get(String(r.supplier_email).trim());
    }
    if (!supplier) errors.push('Unknown or missing supplier_email (supplier account must exist)');

    let part = null;
    if (!oem) errors.push('Missing oem_number');
    else {
      part = db.prepare('SELECT id, name_en FROM spare_parts WHERE LOWER(oem_number) = LOWER(?)').get(oem);
      if (!part) errors.push(`Spare part OEM number not found in catalog: ${oem}`);
    }

    if (!['original', 'oem', 'aftermarket', 'used'].includes(cond)) errors.push(`Invalid condition_type: ${cond}`);
    if (!['in_stock', 'low_stock', 'out_of_stock', 'on_order', 'unknown'].includes(stock)) errors.push(`Invalid stock_status: ${stock}`);
    if (price !== null && (!Number.isFinite(price) || price < 0)) errors.push(`Invalid price_egp: ${priceRaw}`);

    if (price === null) missing.push('price_egp');
    if (qty === null) missing.push('stock_quantity');
    if (!r.warranty_en) missing.push('warranty_en');

    if (errors.length === 0 && supplier && part) {
      const batchKey = `offer:${supplier.id}:${part.id}:${cond}`;
      if (seenKeys.has(batchKey)) {
        duplicateRef = `intra-batch:${batchKey}`;
      } else {
        seenKeys.add(batchKey);
        const existing = db.prepare('SELECT id FROM supplier_offers WHERE supplier_id = ? AND spare_part_id = ? AND condition_type = ?').get(supplier.id, part.id, cond);
        if (existing) duplicateRef = `supplier_offers:${existing.id}`;
      }
    }

    normalized = {
      supplier_id: supplier ? supplier.id : null,
      supplier_email: r.supplier_email || null,
      spare_part_id: part ? part.id : null,
      oem_number: oem,
      condition_type: cond,
      price_egp: price,
      stock_status: stock,
      stock_quantity: qty,
      warranty_en: r.warranty_en || null,
      warranty_ar: r.warranty_ar || null,
      notes_en: r.notes_en || null,
      notes_ar: r.notes_ar || null,
      data_source: r.data_source || defaultDataSource || 'supplier_import',
    };
  }

  else if (targetType === 'service_centers') {
    const nameEn = String(r.name_en || '').trim();
    const nameAr = String(r.name_ar || nameEn).trim();
    const gov = String(r.governorate || '').trim();
    const ownerEmail = String(r.owner_email || '').trim();
    const owner = ownerEmail ? db.prepare('SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)').get(ownerEmail) : null;

    if (!owner) errors.push('Valid owner_email is required (user must exist)');
    if (!nameEn) errors.push('Missing name_en');
    if (!gov) errors.push('Missing governorate');

    if (!r.phone) missing.push('phone');
    if (!r.latitude || !r.longitude) missing.push('coordinates');

    if (errors.length === 0 && owner) {
      const existing = db.prepare('SELECT id FROM service_centers WHERE user_id = ?').get(owner.id);
      if (existing) duplicateRef = `service_centers:${existing.id}`;
    }

    normalized = {
      user_id: owner ? owner.id : null,
      name_en: nameEn, name_ar: nameAr, governorate: gov, city: r.city || null,
      address_en: r.address_en || null, address_ar: r.address_ar || null,
      latitude: toNullableNumber(r.latitude), longitude: toNullableNumber(r.longitude),
      phone: r.phone || null, whatsapp: r.whatsapp || null,
      working_hours_en: r.working_hours_en || null, working_hours_ar: r.working_hours_ar || null,
      supported_brands_json: JSON.stringify(String(r.supported_brands || '').split(',').map((s) => slugify(s)).filter(Boolean)),
      services_json: JSON.stringify(String(r.services || '').split(',').map((s) => s.trim()).filter(Boolean)),
      description_en: r.description_en || null, description_ar: r.description_ar || null,
    };
  }

  let validationStatus = 'valid';
  if (errors.length > 0) validationStatus = 'error';
  else if (duplicateRef) validationStatus = 'duplicate';
  else if (missing.length > 0) validationStatus = 'warning_missing';

  return { raw: r, normalized, validationStatus, errors, missing, duplicateRef };
}

function stageRows({ db = getDb(), uploadedBy, targetType, fileName, fileFormat, dataSource, sourceUrl = null, rows, actingSupplier = null }) {
  if (!TEMPLATE_SCHEMAS[targetType]) {
    throw new Error(`Invalid target_type: ${targetType}`);
  }
  const seenKeys = new Set();
  const analyzed = rows.map((raw, idx) => ({
    rowNumber: idx + 1,
    ...validateAndNormalizeRow(targetType, raw, { db, seenKeys, defaultDataSource: dataSource, defaultSourceUrl: sourceUrl, actingSupplier }),
  }));

  const stats = {
    total: analyzed.length,
    valid: analyzed.filter((a) => a.validationStatus === 'valid').length,
    warning_missing: analyzed.filter((a) => a.validationStatus === 'warning_missing').length,
    duplicate: analyzed.filter((a) => a.validationStatus === 'duplicate').length,
    error: analyzed.filter((a) => a.validationStatus === 'error').length,
  };

  let batchId;
  const tx = db.transaction(() => {
    const res = db.prepare(`
      INSERT INTO import_batches (uploaded_by, target_type, file_name, file_format, data_source, source_url, total_rows, valid_rows, duplicate_rows, error_rows, missing_info_rows, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_review')
    `).run(
      uploadedBy || null, targetType, fileName, fileFormat, dataSource || 'manual_upload', sourceUrl,
      stats.total, stats.valid, stats.duplicate, stats.error, stats.warning_missing
    );
    batchId = Number(res.lastInsertRowid);

    const insRow = db.prepare(`
      INSERT INTO import_rows (batch_id, row_number, raw_json, normalized_json, validation_status, errors_json, missing_fields_json, duplicate_of_ref, action_taken)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `);
    for (const a of analyzed) {
      insRow.run(
        batchId, a.rowNumber, JSON.stringify(a.raw), JSON.stringify(a.normalized),
        a.validationStatus, JSON.stringify(a.errors), JSON.stringify(a.missing), a.duplicateRef
      );
    }
  });
  tx();

  notifyAdmins({
    type: 'import_pending',
    titleEn: `New import batch awaiting review (#${batchId})`,
    titleAr: `دفعة استيراد جديدة بانتظار المراجعة (#${batchId})`,
    bodyEn: `${targetType}: ${stats.total} rows (${stats.valid} valid, ${stats.warning_missing} warnings, ${stats.duplicate} duplicates, ${stats.error} errors).`,
    bodyAr: `${targetType}: ${stats.total} صف (${stats.valid} سليم، ${stats.warning_missing} بيانات ناقصة، ${stats.duplicate} مكرر، ${stats.error} خطأ).`,
    linkPath: '/dashboard/admin?tab=imports',
  }, db);

  return { batch_id: batchId, stats };
}

function applyApprovedBatch({ db = getDb(), batchId, adminId, decision, duplicateStrategy = 'skip', reviewNotes = '' }) {
  const batch = db.prepare('SELECT * FROM import_batches WHERE id = ?').get(batchId);
  if (!batch) throw new Error('Import batch not found');
  if (batch.status !== 'pending_review') throw new Error(`Batch is already ${batch.status}`);

  const rows = db.prepare('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY row_number ASC').all(batchId);
  const nowDate = new Date().toISOString().slice(0, 10);

  if (decision === 'reject') {
    const tx = db.transaction(() => {
      db.prepare(`UPDATE import_batches SET status = 'rejected', reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now') WHERE id = ?`)
        .run(adminId, reviewNotes, batchId);
      db.prepare(`UPDATE import_rows SET action_taken = 'rejected' WHERE batch_id = ?`).run(batchId);
    });
    tx();
    return { status: 'rejected', inserted: 0, updated: 0, skipped: rows.length };
  }

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  const tx = db.transaction(() => {
    for (const row of rows) {
      if (row.validation_status === 'error') {
        db.prepare(`UPDATE import_rows SET action_taken = 'skipped' WHERE id = ?`).run(row.id);
        skipped++;
        continue;
      }

      const n = JSON.parse(row.normalized_json);
      const isDup = row.validation_status === 'duplicate';
      const existingRef = row.duplicate_of_ref || '';

      if (isDup && duplicateStrategy === 'skip') {
        db.prepare(`UPDATE import_rows SET action_taken = 'skipped' WHERE id = ?`).run(row.id);
        skipped++;
        continue;
      }

      if (isDup && existingRef.startsWith('intra-batch:')) {
        db.prepare(`UPDATE import_rows SET action_taken = 'skipped' WHERE id = ?`).run(row.id);
        skipped++;
        continue;
      }

      if (batch.target_type === 'vehicles') {
        let brand = db.prepare('SELECT id FROM car_brands WHERE slug = ?').get(n.brand_slug);
        if (!brand) {
          const r = db.prepare(`INSERT INTO car_brands (slug, name_en, name_ar, region, data_source, source_url, verification_status, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, 'verified', ?)`)
            .run(n.brand_slug, n.brand_name_en, n.brand_name_ar, n.region, n.data_source, n.source_url, nowDate);
          brand = { id: Number(r.lastInsertRowid) };
        }
        let model = db.prepare('SELECT id FROM car_models WHERE brand_id = ? AND slug = ?').get(brand.id, n.model_slug);
        if (!model) {
          const r = db.prepare(`INSERT INTO car_models (brand_id, slug, name_en, name_ar, body_type, data_source, source_url, verification_status, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'verified', ?)`)
            .run(brand.id, n.model_slug, n.model_name_en, n.model_name_ar, n.body_type, n.data_source, n.source_url, nowDate);
          model = { id: Number(r.lastInsertRowid) };
        }
        let gen = db.prepare('SELECT id FROM car_generations WHERE model_id = ? AND code = ?').get(model.id, n.generation_code);
        if (!gen) {
          const r = db.prepare(`INSERT INTO car_generations (model_id, code, name_en, name_ar, year_start, year_end, data_source, source_url, verification_status, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)`)
            .run(model.id, n.generation_code, n.generation_name_en, n.generation_name_ar, n.year_from, n.year_to, n.data_source, n.source_url, nowDate);
          gen = { id: Number(r.lastInsertRowid) };
        }
        let engineId = null;
        if (n.engine_code) {
          let eng = db.prepare('SELECT id FROM car_engines WHERE brand_id = ? AND engine_code = ?').get(brand.id, n.engine_code);
          if (!eng) {
            const r = db.prepare(`INSERT INTO car_engines (brand_id, engine_code, name_en, name_ar, displacement_cc, fuel_type, horsepower_hp, torque_nm, data_source, source_url, verification_status, last_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)`)
              .run(brand.id, n.engine_code, n.engine_name_en, n.engine_name_ar, n.displacement_cc, n.fuel_type, n.horsepower_hp, n.torque_nm, n.data_source, n.source_url, nowDate);
            eng = { id: Number(r.lastInsertRowid) };
          }
          engineId = eng.id;
        }
        if (isDup && existingRef.startsWith('car_trims:')) {
          const id = Number(existingRef.split(':')[1]);
          db.prepare(`
            UPDATE car_trims SET trim_name_ar = ?, year_to = COALESCE(?, year_to), transmission_type = COALESCE(?, transmission_type),
              transmission_gears = COALESCE(?, transmission_gears), drivetrain = COALESCE(?, drivetrain),
              tire_size_front = COALESCE(?, tire_size_front), battery_spec = COALESCE(?, battery_spec),
              length_mm = COALESCE(?, length_mm), width_mm = COALESCE(?, width_mm), height_mm = COALESCE(?, height_mm),
              trunk_capacity_l = COALESCE(?, trunk_capacity_l), fuel_tank_l = COALESCE(?, fuel_tank_l),
              data_source = ?, source_url = COALESCE(?, source_url), last_verified_at = ?, updated_at = datetime('now')
            WHERE id = ?
          `).run(
            n.trim_name_ar, n.year_to, n.transmission_type, n.transmission_gears, n.drivetrain,
            n.tire_size_front, n.battery_spec, n.length_mm, n.width_mm, n.height_mm,
            n.trunk_capacity_l, n.fuel_tank_l, n.data_source, n.source_url, nowDate, id
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'updated' WHERE id = ?`).run(row.id);
          updated++;
        } else {
          db.prepare(`
            INSERT INTO car_trims (model_id, generation_id, engine_id, year_from, year_to, trim_name_en, trim_name_ar, transmission_type, transmission_gears, drivetrain, tire_size_front, battery_spec, length_mm, width_mm, height_mm, trunk_capacity_l, fuel_tank_l, data_source, source_url, verification_status, last_verified_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
          `).run(
            model.id, gen.id, engineId, n.year_from, n.year_to, n.trim_name_en, n.trim_name_ar,
            n.transmission_type, n.transmission_gears, n.drivetrain, n.tire_size_front, n.battery_spec,
            n.length_mm, n.width_mm, n.height_mm, n.trunk_capacity_l, n.fuel_tank_l,
            n.data_source, n.source_url, nowDate
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'inserted' WHERE id = ?`).run(row.id);
          inserted++;
        }
      }

      else if (batch.target_type === 'spare_parts') {
        const cat = db.prepare('SELECT id FROM part_categories WHERE slug = ?').get(n.category_slug);
        let partId;
        if (isDup && existingRef.startsWith('spare_parts:')) {
          partId = Number(existingRef.split(':')[1]);
          db.prepare(`
            UPDATE spare_parts SET name_en = ?, name_ar = ?, description_en = COALESCE(?, description_en),
              description_ar = COALESCE(?, description_ar), classification = ?, warranty_default_en = COALESCE(?, warranty_default_en),
              warranty_default_ar = COALESCE(?, warranty_default_ar), image_url = COALESCE(?, image_url),
              data_source = ?, source_url = COALESCE(?, source_url), last_verified_at = ?, updated_at = datetime('now')
            WHERE id = ?
          `).run(
            n.name_en, n.name_ar, n.description_en, n.description_ar, n.classification,
            n.warranty_en, n.warranty_ar, n.image_url, n.data_source, n.source_url, nowDate, partId
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'updated' WHERE id = ?`).run(row.id);
          updated++;
        } else {
          const r = db.prepare(`
            INSERT INTO spare_parts (category_id, oem_number, manufacturer_brand, name_en, name_ar, classification, description_en, description_ar, image_url, warranty_default_en, warranty_default_ar, data_source, source_url, verification_status, last_verified_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
          `).run(
            cat.id, n.oem_number, n.manufacturer_brand, n.name_en, n.name_ar, n.classification,
            n.description_en, n.description_ar, n.image_url, n.warranty_en, n.warranty_ar,
            n.data_source, n.source_url, nowDate
          );
          partId = Number(r.lastInsertRowid);
          db.prepare(`UPDATE import_rows SET action_taken = 'inserted' WHERE id = ?`).run(row.id);
          inserted++;
        }
        if (n.compatible_brand_slug) {
          const b = db.prepare('SELECT id FROM car_brands WHERE slug = ?').get(n.compatible_brand_slug);
          if (b) {
            const m = n.compatible_model_slug ? db.prepare('SELECT id FROM car_models WHERE brand_id = ? AND slug = ?').get(b.id, n.compatible_model_slug) : null;
            const exists = db.prepare('SELECT id FROM part_vehicle_compatibility WHERE spare_part_id = ? AND brand_id = ? AND IFNULL(model_id,-1) = IFNULL(?,-1)').get(partId, b.id, m ? m.id : null);
            if (!exists) {
              db.prepare(`INSERT INTO part_vehicle_compatibility (spare_part_id, brand_id, model_id, year_from, year_to, fitment_notes_en, fitment_notes_ar, data_source, source_url, verification_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')`)
                .run(partId, b.id, m ? m.id : null, n.year_from, n.year_to, n.fitment_notes_en, n.fitment_notes_ar, n.data_source, n.source_url);
            }
          }
        }
      }

      else if (batch.target_type === 'supplier_offers') {
        if (isDup && existingRef.startsWith('supplier_offers:')) {
          const offerId = Number(existingRef.split(':')[1]);
          db.prepare(`
            UPDATE supplier_offers SET price_egp = ?, stock_status = ?, stock_quantity = ?,
              warranty_en = COALESCE(?, warranty_en), warranty_ar = COALESCE(?, warranty_ar),
              notes_en = COALESCE(?, notes_en), notes_ar = COALESCE(?, notes_ar),
              data_source = ?, is_active = 1, last_price_update = datetime('now'), updated_at = datetime('now')
            WHERE id = ?
          `).run(n.price_egp, n.stock_status, n.stock_quantity, n.warranty_en, n.warranty_ar, n.notes_en, n.notes_ar, n.data_source, offerId);
          db.prepare(`UPDATE import_rows SET action_taken = 'updated' WHERE id = ?`).run(row.id);
          updated++;
        } else {
          db.prepare(`
            INSERT INTO supplier_offers (supplier_id, spare_part_id, condition_type, price_egp, stock_status, stock_quantity, warranty_en, warranty_ar, notes_en, notes_ar, data_source, last_price_update)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(supplier_id, spare_part_id, condition_type) DO UPDATE SET
              price_egp = excluded.price_egp, stock_status = excluded.stock_status, stock_quantity = excluded.stock_quantity,
              last_price_update = datetime('now'), updated_at = datetime('now')
          `).run(
            n.supplier_id, n.spare_part_id, n.condition_type, n.price_egp, n.stock_status, n.stock_quantity,
            n.warranty_en, n.warranty_ar, n.notes_en, n.notes_ar, n.data_source
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'inserted' WHERE id = ?`).run(row.id);
          inserted++;
        }
      }

      else if (batch.target_type === 'service_centers') {
        if (isDup && existingRef.startsWith('service_centers:')) {
          const id = Number(existingRef.split(':')[1]);
          db.prepare(`
            UPDATE service_centers SET name_en = ?, name_ar = ?, governorate = ?, city = ?, address_en = ?, address_ar = ?,
              latitude = COALESCE(?, latitude), longitude = COALESCE(?, longitude), phone = COALESCE(?, phone),
              whatsapp = COALESCE(?, whatsapp), working_hours_en = COALESCE(?, working_hours_en), working_hours_ar = COALESCE(?, working_hours_ar),
              supported_brands_json = ?, services_json = ?, updated_at = datetime('now')
            WHERE id = ?
          `).run(
            n.name_en, n.name_ar, n.governorate, n.city, n.address_en, n.address_ar,
            n.latitude, n.longitude, n.phone, n.whatsapp, n.working_hours_en, n.working_hours_ar,
            n.supported_brands_json, n.services_json, id
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'updated' WHERE id = ?`).run(row.id);
          updated++;
        } else {
          db.prepare(`
            INSERT INTO service_centers (user_id, name_en, name_ar, governorate, city, address_en, address_ar, latitude, longitude, phone, whatsapp, working_hours_en, working_hours_ar, supported_brands_json, services_json, description_en, description_ar, verification_status, verified_by, verified_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?, datetime('now'))
          `).run(
            n.user_id, n.name_en, n.name_ar, n.governorate, n.city, n.address_en, n.address_ar,
            n.latitude, n.longitude, n.phone, n.whatsapp, n.working_hours_en, n.working_hours_ar,
            n.supported_brands_json, n.services_json, n.description_en, n.description_ar, adminId
          );
          db.prepare(`UPDATE import_rows SET action_taken = 'inserted' WHERE id = ?`).run(row.id);
          inserted++;
        }
      }
    }

    db.prepare(`
      UPDATE import_batches SET status = 'approved', reviewed_by = ?, review_notes = ?, reviewed_at = datetime('now') WHERE id = ?
    `).run(adminId, reviewNotes, batchId);
  });
  tx();

  return { status: 'approved', inserted, updated, skipped };
}

module.exports = { TEMPLATE_SCHEMAS, generateTemplateBuffer, parseUploadedFile, stageRows, applyApprovedBatch };
