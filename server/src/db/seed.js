require('dotenv').config({ path: require('path').resolve(__dirname, '../../../.env') });
const bcrypt = require('bcryptjs');
const { getDb, runMigrations, closeDb } = require('./connection');
const { LAST_VERIFIED_AT: V_DATE, BRANDS, MODELS, GENERATIONS, ENGINES, TRIMS, COMMON_PROBLEMS } = require('../data/verifiedVehicles');
const { LAST_VERIFIED_AT: P_DATE, PART_CATEGORIES, SPARE_PARTS } = require('../data/verifiedParts');
const { LAST_VERIFIED_AT: C_DATE, OFFICIAL_SERVICE_CENTERS } = require('../data/verifiedOfficialCenters');

function seedDatabase(db = getDb()) {
  runMigrations(db);

  const tx = db.transaction(() => {
    // 1. Bootstrap Admin account only (no fake customers/suppliers/service centers!)
    const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'admin@sayarti.eg').trim().toLowerCase();
    const adminPass = process.env.ADMIN_BOOTSTRAP_PASSWORD || 'Admin@Sayarti3!';
    const adminName = process.env.ADMIN_BOOTSTRAP_NAME || 'Sayarti Administrator';
    const existingAdmin = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
    if (!existingAdmin) {
      const hash = bcrypt.hashSync(adminPass, 10);
      db.prepare(`
        INSERT INTO users (email, password_hash, full_name, role, preferred_lang, preferred_theme)
        VALUES (?, ?, ?, 'admin', 'ar', 'system')
      `).run(adminEmail, hash, adminName);
    }

    // 2. Brands
    const brandMap = {};
    const upsertBrand = db.prepare(`
      INSERT INTO car_brands (slug, name_en, name_ar, origin_country_en, origin_country_ar, region, egypt_authorized_agent_en, egypt_authorized_agent_ar, wmi_prefixes_json, data_source, source_url, verification_status, last_verified_at)
      VALUES (@slug, @name_en, @name_ar, @origin_country_en, @origin_country_ar, @region, @egypt_authorized_agent_en, @egypt_authorized_agent_ar, @wmi_prefixes_json, @data_source, @source_url, 'verified', @last_verified_at)
      ON CONFLICT(slug) DO UPDATE SET
        name_en = excluded.name_en,
        name_ar = excluded.name_ar,
        wmi_prefixes_json = excluded.wmi_prefixes_json,
        egypt_authorized_agent_en = excluded.egypt_authorized_agent_en,
        egypt_authorized_agent_ar = excluded.egypt_authorized_agent_ar,
        updated_at = datetime('now')
    `);
    for (const b of BRANDS) {
      upsertBrand.run({
        ...b,
        wmi_prefixes_json: JSON.stringify(b.wmi_prefixes || []),
        last_verified_at: V_DATE,
      });
      const row = db.prepare('SELECT id FROM car_brands WHERE slug = ?').get(b.slug);
      brandMap[b.slug] = row.id;
    }

    // 3. Models
    const modelMap = {};
    const upsertModel = db.prepare(`
      INSERT INTO car_models (brand_id, slug, name_en, name_ar, body_type, popularity_tier_egypt, data_source, source_url, verification_status, last_verified_at)
      VALUES (@brand_id, @slug, @name_en, @name_ar, @body_type, @tier, @data_source, @source_url, 'verified', @last_verified_at)
      ON CONFLICT(brand_id, slug) DO UPDATE SET
        name_en = excluded.name_en,
        name_ar = excluded.name_ar,
        body_type = excluded.body_type,
        updated_at = datetime('now')
    `);
    for (const m of MODELS) {
      const b = BRANDS.find((x) => x.slug === m.brand);
      upsertModel.run({
        brand_id: brandMap[m.brand],
        slug: m.slug,
        name_en: m.name_en,
        name_ar: m.name_ar,
        body_type: m.body_type,
        tier: m.tier || 'common',
        data_source: b.data_source,
        source_url: b.source_url,
        last_verified_at: V_DATE,
      });
      const row = db.prepare('SELECT id FROM car_models WHERE brand_id = ? AND slug = ?').get(brandMap[m.brand], m.slug);
      modelMap[`${m.brand}:${m.slug}`] = row.id;
    }

    // 4. Generations
    const genMap = {};
    const upsertGen = db.prepare(`
      INSERT INTO car_generations (model_id, code, name_en, name_ar, year_start, year_end, chassis_notes_en, chassis_notes_ar, data_source, source_url, verification_status, last_verified_at)
      VALUES (@model_id, @code, @name_en, @name_ar, @year_start, @year_end, @chassis_notes_en, @chassis_notes_ar, @data_source, @source_url, 'verified', @last_verified_at)
      ON CONFLICT(model_id, code) DO UPDATE SET
        name_en = excluded.name_en,
        name_ar = excluded.name_ar,
        year_start = excluded.year_start,
        year_end = excluded.year_end
    `);
    for (const g of GENERATIONS) {
      const b = BRANDS.find((x) => x.slug === g.brand);
      const mid = modelMap[`${g.brand}:${g.model}`];
      upsertGen.run({
        model_id: mid,
        code: g.code,
        name_en: g.name_en,
        name_ar: g.name_ar,
        year_start: g.year_start,
        year_end: g.year_end ?? null,
        chassis_notes_en: g.notes_en || null,
        chassis_notes_ar: g.notes_ar || null,
        data_source: b.data_source,
        source_url: b.source_url,
        last_verified_at: V_DATE,
      });
      const row = db.prepare('SELECT id FROM car_generations WHERE model_id = ? AND code = ?').get(mid, g.code);
      genMap[`${g.brand}:${g.model}:${g.code}`] = row.id;
    }

    // 5. Engines (idempotent check by brand_id + engine_code)
    const engMap = {};
    for (const e of ENGINES) {
      const b = BRANDS.find((x) => x.slug === e.brand);
      const existing = db.prepare('SELECT id FROM car_engines WHERE brand_id = ? AND engine_code = ?').get(brandMap[e.brand], e.code);
      if (existing) {
        engMap[e.key] = existing.id;
      } else {
        const res = db.prepare(`
          INSERT INTO car_engines (brand_id, engine_code, name_en, name_ar, displacement_cc, cylinders, aspiration, fuel_type, recommended_octane, horsepower_hp, horsepower_rpm, torque_nm, torque_rpm, timing_type, oil_viscosity, oil_capacity_l, data_source, source_url, verification_status, last_verified_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
        `).run(
          brandMap[e.brand], e.code, e.name_en, e.name_ar,
          e.cc ?? null, e.cyl ?? null, e.asp ?? null, e.fuel, e.octane ?? null,
          e.hp ?? null, e.hp_rpm ?? null, e.nm ?? null, e.nm_rpm ?? null,
          e.timing ?? null, e.oil_visc ?? null, e.oil_cap ?? null,
          b.data_source, b.source_url, V_DATE
        );
        engMap[e.key] = Number(res.lastInsertRowid);
      }
    }

    // 6. Trims (idempotent check by model_id + generation_id + trim_name_en + year_from)
    for (const t of TRIMS) {
      const b = BRANDS.find((x) => x.slug === t.brand);
      const mid = modelMap[`${t.brand}:${t.model}`];
      const gid = genMap[`${t.brand}:${t.model}:${t.gen}`];
      const eid = engMap[t.eng] || null;
      const existing = db.prepare(
        'SELECT id FROM car_trims WHERE model_id = ? AND generation_id = ? AND trim_name_en = ? AND year_from = ?'
      ).get(mid, gid, t.en, t.y1);
      if (!existing) {
        db.prepare(`
          INSERT INTO car_trims (model_id, generation_id, engine_id, year_from, year_to, trim_name_en, trim_name_ar, transmission_type, transmission_gears, drivetrain, length_mm, width_mm, height_mm, wheelbase_mm, ground_clearance_mm, curb_weight_kg, trunk_capacity_l, fuel_tank_l, fuel_consumption_l_100km, tire_size_front, battery_spec, seats, airbags_count, assembly_country_en, assembly_country_ar, data_source, source_url, verification_status, last_verified_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
        `).run(
          mid, gid, eid, t.y1, t.y2 ?? null, t.en, t.ar,
          t.trans ?? null, t.gears ?? null, t.drv ?? null,
          t.l ?? null, t.w ?? null, t.h ?? null, t.wb ?? null, t.gc ?? null,
          t.wt ?? null, t.trunk ?? null, t.tank ?? null, t.fc ?? null,
          t.tire ?? null, t.bat ?? null, t.seats ?? null, t.airbags ?? null,
          t.asm_en ?? null, t.asm_ar ?? null,
          b.data_source, b.source_url, V_DATE
        );
      }
    }

    // 7. Common Problems & Maintenance Guidance
    for (const p of COMMON_PROBLEMS) {
      const mid = modelMap[`${p.brand}:${p.model}`];
      const gid = p.gen ? genMap[`${p.brand}:${p.model}:${p.gen}`] : null;
      const existing = db.prepare('SELECT id FROM vehicle_common_problems WHERE model_id = ? AND title_en = ?').get(mid, p.title_en);
      if (!existing) {
        db.prepare(`
          INSERT INTO vehicle_common_problems (model_id, generation_id, title_en, title_ar, description_en, description_ar, typical_mileage_km, severity, maintenance_advice_en, maintenance_advice_ar, related_category_slug, data_source, verification_status, last_verified_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
        `).run(
          mid, gid, p.title_en, p.title_ar, p.desc_en, p.desc_ar,
          p.mileage, p.severity, p.advice_en, p.advice_ar, p.cat, p.source, V_DATE
        );
      }
    }

    // 8. Spare Part Categories (all 13)
    const catMap = {};
    const upsertCat = db.prepare(`
      INSERT INTO part_categories (slug, name_en, name_ar, icon_key, sort_order)
      VALUES (@slug, @name_en, @name_ar, @icon_key, @sort_order)
      ON CONFLICT(slug) DO UPDATE SET
        name_en = excluded.name_en,
        name_ar = excluded.name_ar,
        icon_key = excluded.icon_key,
        sort_order = excluded.sort_order
    `);
    for (const c of PART_CATEGORIES) {
      upsertCat.run(c);
      catMap[c.slug] = db.prepare('SELECT id FROM part_categories WHERE slug = ?').get(c.slug).id;
    }

    // 9. Spare Parts & Verified Compatibility (ZERO fake supplier offers or EGP prices!)
    for (const sp of SPARE_PARTS) {
      let partRow = db.prepare('SELECT id FROM spare_parts WHERE oem_number = ? AND manufacturer_brand = ?').get(sp.oem_number, sp.manufacturer_brand);
      if (!partRow) {
        const res = db.prepare(`
          INSERT INTO spare_parts (category_id, oem_number, manufacturer_brand, name_en, name_ar, classification, description_en, description_ar, specs_json, data_source, source_url, verification_status, last_verified_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified', ?)
        `).run(
          catMap[sp.category], sp.oem_number, sp.manufacturer_brand,
          sp.name_en, sp.name_ar, sp.classification,
          sp.description_en, sp.description_ar,
          JSON.stringify(sp.specs || {}), sp.data_source, sp.source_url, P_DATE
        );
        partRow = { id: Number(res.lastInsertRowid) };
      }

      for (const comp of (sp.compat || [])) {
        const bid = brandMap[comp.brand];
        const mid = comp.model ? modelMap[`${comp.brand}:${comp.model}`] : null;
        const gid = comp.gen && comp.model ? genMap[`${comp.brand}:${comp.model}:${comp.gen}`] : null;
        const exists = db.prepare(`
          SELECT id FROM part_vehicle_compatibility
          WHERE spare_part_id = ? AND brand_id = ? AND IFNULL(model_id, -1) = IFNULL(?, -1) AND IFNULL(generation_id, -1) = IFNULL(?, -1)
        `).get(partRow.id, bid, mid, gid);
        if (!exists) {
          db.prepare(`
            INSERT INTO part_vehicle_compatibility (spare_part_id, brand_id, model_id, generation_id, year_from, year_to, fitment_notes_en, fitment_notes_ar, data_source, source_url, verification_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')
          `).run(
            partRow.id, bid, mid, gid, comp.year_from ?? null, comp.year_to ?? null,
            comp.notes_en || null, comp.notes_ar || null, sp.data_source, sp.source_url
          );
        }
      }
    }

    // 10. Verified Official Authorized Agent Service Centers (separate table from partner service_centers)
    const upsertOfficialCenter = db.prepare(`
      INSERT INTO official_service_centers (
        slug, name_en, name_ar, agent_name_en, agent_name_ar,
        governorate, city, address_en, address_ar, latitude, longitude,
        phone, working_hours_en, working_hours_ar,
        supported_brands_json, services_json, data_source, source_url, last_verified_at
      )
      VALUES (
        @slug, @name_en, @name_ar, @agent_name_en, @agent_name_ar,
        @governorate, @city, @address_en, @address_ar, @latitude, @longitude,
        @phone, @working_hours_en, @working_hours_ar,
        @supported_brands_json, @services_json, @data_source, @source_url, @last_verified_at
      )
      ON CONFLICT(slug) DO UPDATE SET
        name_en = excluded.name_en,
        name_ar = excluded.name_ar,
        agent_name_en = excluded.agent_name_en,
        agent_name_ar = excluded.agent_name_ar,
        governorate = excluded.governorate,
        city = excluded.city,
        address_en = excluded.address_en,
        address_ar = excluded.address_ar,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        phone = excluded.phone,
        working_hours_en = excluded.working_hours_en,
        working_hours_ar = excluded.working_hours_ar,
        supported_brands_json = excluded.supported_brands_json,
        services_json = excluded.services_json,
        data_source = excluded.data_source,
        source_url = excluded.source_url,
        last_verified_at = excluded.last_verified_at
    `);
    for (const oc of OFFICIAL_SERVICE_CENTERS) {
      upsertOfficialCenter.run({
        slug: oc.slug,
        name_en: oc.name_en,
        name_ar: oc.name_ar,
        agent_name_en: oc.agent_name_en || null,
        agent_name_ar: oc.agent_name_ar || null,
        governorate: oc.governorate,
        city: oc.city || null,
        address_en: oc.address_en || null,
        address_ar: oc.address_ar || null,
        latitude: oc.latitude,
        longitude: oc.longitude,
        phone: oc.phone || null,
        working_hours_en: oc.working_hours_en || null,
        working_hours_ar: oc.working_hours_ar || null,
        supported_brands_json: JSON.stringify(oc.supported_brands || []),
        services_json: JSON.stringify(oc.services || []),
        data_source: oc.data_source,
        source_url: oc.source_url || null,
        last_verified_at: C_DATE,
      });
    }
  });

  tx();

  return {
    brands: db.prepare('SELECT COUNT(*) AS c FROM car_brands').get().c,
    models: db.prepare('SELECT COUNT(*) AS c FROM car_models').get().c,
    generations: db.prepare('SELECT COUNT(*) AS c FROM car_generations').get().c,
    engines: db.prepare('SELECT COUNT(*) AS c FROM car_engines').get().c,
    trims: db.prepare('SELECT COUNT(*) AS c FROM car_trims').get().c,
    problems: db.prepare('SELECT COUNT(*) AS c FROM vehicle_common_problems').get().c,
    categories: db.prepare('SELECT COUNT(*) AS c FROM part_categories').get().c,
    parts: db.prepare('SELECT COUNT(*) AS c FROM spare_parts').get().c,
    compatibilities: db.prepare('SELECT COUNT(*) AS c FROM part_vehicle_compatibility').get().c,
    suppliers: db.prepare('SELECT COUNT(*) AS c FROM suppliers').get().c,
    offers: db.prepare('SELECT COUNT(*) AS c FROM supplier_offers').get().c,
    serviceCenters: db.prepare('SELECT COUNT(*) AS c FROM service_centers').get().c,
    officialServiceCenters: db.prepare('SELECT COUNT(*) AS c FROM official_service_centers').get().c,
  };
}

if (require.main === module) {
  const counts = seedDatabase();
  console.log('[Sayarti 3.0] Verified baseline seed complete:', counts);
  closeDb();
}

module.exports = { seedDatabase };
