const express = require('express');
const { getDb } = require('../db/connection');
const { requireRole } = require('../middleware/auth');
const { haversineKm, safeJsonParse, toNullableNumber } = require('../utils/validation');

const router = express.Router();

// GET /api/service-centers (Public verified registered partners + verified official authorized centers)
router.get('/', (req, res) => {
  const db = getDb();
  const { governorate, brand, service, q, lat, lng } = req.query;
  const searchLower = q ? `%${String(q).toLowerCase()}%` : null;
  const searchRaw = q ? `%${q}%` : null;

  const partnerWhere = [`verification_status = 'verified'`];
  const partnerParams = [];
  if (governorate) { partnerWhere.push('governorate = ?'); partnerParams.push(governorate); }
  if (q) {
    partnerWhere.push(`(LOWER(name_en) LIKE ? OR name_ar LIKE ? OR LOWER(IFNULL(city,'')) LIKE ? OR LOWER(IFNULL(address_en,'')) LIKE ? OR IFNULL(address_ar,'') LIKE ?)`);
    partnerParams.push(searchLower, searchRaw, searchLower, searchLower, searchRaw);
  }

  let registeredCenters = db.prepare(`SELECT * FROM service_centers WHERE ${partnerWhere.join(' AND ')} ORDER BY name_en ASC`).all(...partnerParams)
    .map((c) => {
      const supported_brands = safeJsonParse(c.supported_brands_json, []);
      const services = safeJsonParse(c.services_json, []);
      const distance_km = lat && lng ? haversineKm(lat, lng, c.latitude, c.longitude) : null;
      return {
        ...c,
        source_type: 'registered_partner',
        supported_brands,
        services,
        distance_km,
      };
    });

  const officialWhere = ['1 = 1'];
  const officialParams = [];
  if (governorate) { officialWhere.push('governorate = ?'); officialParams.push(governorate); }
  if (q) {
    officialWhere.push(`(LOWER(name_en) LIKE ? OR name_ar LIKE ? OR LOWER(IFNULL(city,'')) LIKE ? OR LOWER(IFNULL(address_en,'')) LIKE ? OR IFNULL(address_ar,'') LIKE ? OR LOWER(IFNULL(agent_name_en,'')) LIKE ? OR IFNULL(agent_name_ar,'') LIKE ?)`);
    officialParams.push(searchLower, searchRaw, searchLower, searchLower, searchRaw, searchLower, searchRaw);
  }

  let officialCenters = db.prepare(`SELECT * FROM official_service_centers WHERE ${officialWhere.join(' AND ')} ORDER BY name_en ASC`).all(...officialParams)
    .map((c) => {
      const supported_brands = safeJsonParse(c.supported_brands_json, []);
      const services = safeJsonParse(c.services_json, []);
      const distance_km = lat && lng ? haversineKm(lat, lng, c.latitude, c.longitude) : null;
      return {
        ...c,
        id: `official-${c.id}`,
        official_id: c.id,
        source_type: 'official_agent',
        verification_status: 'verified',
        supported_brands,
        services,
        distance_km,
      };
    });

  if (brand) {
    const bSlug = String(brand).toLowerCase();
    registeredCenters = registeredCenters.filter((c) => c.supported_brands.includes(bSlug));
    officialCenters = officialCenters.filter((c) => c.supported_brands.includes(bSlug));
  }
  if (service) {
    const svc = String(service);
    registeredCenters = registeredCenters.filter((c) => c.services.includes(svc));
    officialCenters = officialCenters.filter((c) => c.services.includes(svc));
  }

  const byDistance = (a, b) => {
    if (a.distance_km === null && b.distance_km === null) return 0;
    if (a.distance_km === null) return 1;
    if (b.distance_km === null) return -1;
    return a.distance_km - b.distance_km;
  };

  const supplierWhere = [`verification_status = 'verified'`, `latitude IS NOT NULL`, `longitude IS NOT NULL`];
  const supplierParams = [];
  if (governorate) { supplierWhere.push('governorate = ?'); supplierParams.push(governorate); }
  if (q) {
    supplierWhere.push(`(LOWER(business_name_en) LIKE ? OR business_name_ar LIKE ? OR LOWER(IFNULL(city,'')) LIKE ? OR LOWER(IFNULL(address_en,'')) LIKE ? OR IFNULL(address_ar,'') LIKE ?)`);
    supplierParams.push(searchLower, searchRaw, searchLower, searchLower, searchRaw);
  }

  const suppliersWithLocation = db.prepare(`SELECT * FROM suppliers WHERE ${supplierWhere.join(' AND ')} ORDER BY business_name_en ASC`).all(...supplierParams)
    .map((s) => {
      const distance_km = lat && lng ? haversineKm(lat, lng, s.latitude, s.longitude) : null;
      return {
        id: `supplier-${s.id}`,
        supplier_id: s.id,
        source_type: 'verified_supplier',
        name_en: s.business_name_en,
        name_ar: s.business_name_ar,
        governorate: s.governorate,
        city: s.city,
        address_en: s.address_en,
        address_ar: s.address_ar,
        phone: s.phone,
        whatsapp: s.whatsapp,
        latitude: s.latitude,
        longitude: s.longitude,
        verification_status: 'verified',
        supported_brands: [],
        services: [],
        distance_km,
      };
    });

  let centers = [...registeredCenters, ...officialCenters];
  if (lat && lng) {
    registeredCenters.sort(byDistance);
    officialCenters.sort(byDistance);
    suppliersWithLocation.sort(byDistance);
    centers.sort(byDistance);
  }

  res.json({
    centers,
    registered_centers: registeredCenters,
    official_centers: officialCenters,
    suppliers_with_location: suppliersWithLocation,
  });
});

// Service center owner profile management
router.get('/me/profile', requireRole('service_center'), (req, res) => {
  const db = getDb();
  const profile = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  res.json({
    profile: {
      ...profile,
      supported_brands: safeJsonParse(profile.supported_brands_json, []),
      services: safeJsonParse(profile.services_json, []),
    },
  });
});

router.put('/me/profile', requireRole('service_center'), (req, res) => {
  const db = getDb();
  const b = req.body || {};
  db.prepare(`
    UPDATE service_centers SET
      name_en = COALESCE(?, name_en),
      name_ar = COALESCE(?, name_ar),
      governorate = COALESCE(?, governorate),
      city = COALESCE(?, city),
      address_en = COALESCE(?, address_en),
      address_ar = COALESCE(?, address_ar),
      latitude = COALESCE(?, latitude),
      longitude = COALESCE(?, longitude),
      phone = COALESCE(?, phone),
      whatsapp = COALESCE(?, whatsapp),
      working_hours_en = COALESCE(?, working_hours_en),
      working_hours_ar = COALESCE(?, working_hours_ar),
      supported_brands_json = COALESCE(?, supported_brands_json),
      services_json = COALESCE(?, services_json),
      description_en = COALESCE(?, description_en),
      description_ar = COALESCE(?, description_ar),
      updated_at = datetime('now')
    WHERE user_id = ?
  `).run(
    b.name_en || null, b.name_ar || null, b.governorate || null, b.city || null,
    b.address_en || null, b.address_ar || null,
    b.latitude !== undefined ? toNullableNumber(b.latitude) : null,
    b.longitude !== undefined ? toNullableNumber(b.longitude) : null,
    b.phone || null, b.whatsapp || null, b.working_hours_en || null, b.working_hours_ar || null,
    Array.isArray(b.supported_brands) ? JSON.stringify(b.supported_brands) : null,
    Array.isArray(b.services) ? JSON.stringify(b.services) : null,
    b.description_en || null, b.description_ar || null,
    req.user.id
  );
  const updated = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
  res.json({
    profile: {
      ...updated,
      supported_brands: safeJsonParse(updated.supported_brands_json, []),
      services: safeJsonParse(updated.services_json, []),
    },
  });
});

module.exports = router;
