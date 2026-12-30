const express = require('express');
const bcrypt = require('bcryptjs');
const { getDb } = require('../db/connection');
const { signToken } = require('../utils/security');
const { requireAuth } = require('../middleware/auth');
const { notifyAdmins } = require('../utils/notifications');

const router = express.Router();

router.post('/register', (req, res) => {
  const db = getDb();
  const {
    email, password, full_name, phone, role = 'customer',
    preferred_lang = 'ar', preferred_theme = 'system',
    business_name_en, business_name_ar, governorate, city, address_en, address_ar, whatsapp,
    commercial_reg_no, tax_card_no, latitude, longitude, working_hours_en, working_hours_ar,
    supported_brands, services,
  } = req.body || {};

  if (!email || !password || !full_name) {
    return res.status(400).json({ error: 'Email, password, and full name are required', error_ar: 'البريد الإلكتروني وكلمة المرور والاسم مطلوبون' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters', error_ar: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' });
  }
  // Never allow self-registering as admin
  if (!['customer', 'service_center', 'supplier'].includes(role)) {
    return res.status(400).json({ error: 'Invalid account role', error_ar: 'نوع الحساب غير صالح' });
  }
  if ((role === 'service_center' || role === 'supplier') && !governorate) {
    return res.status(400).json({ error: 'Governorate is required for business accounts', error_ar: 'المحافظة مطلوبة لحسابات الأعمال' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (exists) {
    return res.status(409).json({ error: 'Email is already registered', error_ar: 'هذا البريد الإلكتروني مسجل بالفعل' });
  }

  const hash = bcrypt.hashSync(String(password), 10);
  const lang = preferred_lang === 'en' ? 'en' : 'ar';
  const theme = ['light', 'dark', 'system'].includes(preferred_theme) ? preferred_theme : 'system';

  let userId;
  const tx = db.transaction(() => {
    const r = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone, role, preferred_lang, preferred_theme)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(normalizedEmail, hash, String(full_name).trim(), phone || null, role, lang, theme);
    userId = Number(r.lastInsertRowid);

    if (role === 'supplier') {
      const parsedLat = latitude !== undefined && latitude !== null && String(latitude).trim() !== '' ? Number(latitude) : null;
      const parsedLng = longitude !== undefined && longitude !== null && String(longitude).trim() !== '' ? Number(longitude) : null;
      const safeLat = parsedLat !== null && Number.isFinite(parsedLat) && parsedLat >= -90 && parsedLat <= 90 ? parsedLat : null;
      const safeLng = parsedLng !== null && Number.isFinite(parsedLng) && parsedLng >= -180 && parsedLng <= 180 ? parsedLng : null;
      db.prepare(`
        INSERT INTO suppliers (user_id, business_name_en, business_name_ar, governorate, city, address_en, address_ar, latitude, longitude, phone, whatsapp, email, commercial_reg_no, tax_card_no, verification_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        userId,
        business_name_en || full_name,
        business_name_ar || business_name_en || full_name,
        governorate, city || null, address_en || null, address_ar || null,
        safeLat, safeLng,
        phone || null, whatsapp || phone || null, normalizedEmail,
        commercial_reg_no || null, tax_card_no || null
      );
      notifyAdmins({
        type: 'supplier_verification',
        titleEn: 'New supplier awaiting verification',
        titleAr: 'مورد جديد بانتظار المراجعة والتوثيق',
        bodyEn: `${business_name_en || full_name} (${governorate}) registered as a spare parts supplier.`,
        bodyAr: `قام ${business_name_ar || business_name_en || full_name} (${governorate}) بالتسجيل كمورد قطع غيار.`,
        linkPath: '/dashboard/admin?tab=verifications',
      }, db);
    }

    if (role === 'service_center') {
      db.prepare(`
        INSERT INTO service_centers (user_id, name_en, name_ar, governorate, city, address_en, address_ar, latitude, longitude, phone, whatsapp, working_hours_en, working_hours_ar, supported_brands_json, services_json, verification_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
      `).run(
        userId,
        business_name_en || full_name,
        business_name_ar || business_name_en || full_name,
        governorate, city || null, address_en || null, address_ar || null,
        latitude != null && latitude !== '' ? Number(latitude) : null,
        longitude != null && longitude !== '' ? Number(longitude) : null,
        phone || null, whatsapp || phone || null,
        working_hours_en || null, working_hours_ar || null,
        JSON.stringify(Array.isArray(supported_brands) ? supported_brands : []),
        JSON.stringify(Array.isArray(services) ? services : [])
      );
      notifyAdmins({
        type: 'center_verification',
        titleEn: 'New service center awaiting verification',
        titleAr: 'مركز صيانة جديد بانتظار المراجعة والتوثيق',
        bodyEn: `${business_name_en || full_name} (${governorate}) registered as a service center.`,
        bodyAr: `قام ${business_name_ar || business_name_en || full_name} (${governorate}) بالتسجيل كمركز صيانة.`,
        linkPath: '/dashboard/admin?tab=verifications',
      }, db);
    }
  });
  tx();

  const user = db.prepare(`SELECT id, email, full_name, phone, role, preferred_lang, preferred_theme, is_active FROM users WHERE id = ?`).get(userId);
  if (role === 'supplier') user.supplier = db.prepare('SELECT id, business_name_en, business_name_ar, governorate, verification_status FROM suppliers WHERE user_id = ?').get(userId);
  if (role === 'service_center') user.service_center = db.prepare('SELECT id, name_en, name_ar, governorate, verification_status FROM service_centers WHERE user_id = ?').get(userId);

  const token = signToken(user);
  res.status(201).json({ token, user });
});

router.post('/login', (req, res) => {
  const db = getDb();
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required', error_ar: 'البريد الإلكتروني وكلمة المرور مطلوبان' });
  }
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(String(email).trim());
  if (!user || !user.is_active || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password', error_ar: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' });
  }
  const safeUser = {
    id: user.id, email: user.email, full_name: user.full_name, phone: user.phone,
    role: user.role, preferred_lang: user.preferred_lang, preferred_theme: user.preferred_theme,
  };
  if (user.role === 'supplier') safeUser.supplier = db.prepare('SELECT id, business_name_en, business_name_ar, governorate, verification_status FROM suppliers WHERE user_id = ?').get(user.id) || null;
  if (user.role === 'service_center') safeUser.service_center = db.prepare('SELECT id, name_en, name_ar, governorate, verification_status FROM service_centers WHERE user_id = ?').get(user.id) || null;

  res.json({ token: signToken(safeUser), user: safeUser });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.patch('/preferences', requireAuth, (req, res) => {
  const db = getDb();
  const { preferred_lang, preferred_theme, full_name, phone } = req.body || {};
  const updates = [];
  const params = [];
  if (preferred_lang && ['ar', 'en'].includes(preferred_lang)) { updates.push('preferred_lang = ?'); params.push(preferred_lang); }
  if (preferred_theme && ['light', 'dark', 'system'].includes(preferred_theme)) { updates.push('preferred_theme = ?'); params.push(preferred_theme); }
  if (full_name) { updates.push('full_name = ?'); params.push(String(full_name).trim()); }
  if (phone !== undefined) { updates.push('phone = ?'); params.push(phone || null); }
  if (updates.length > 0) {
    updates.push(`updated_at = datetime('now')`);
    params.push(req.user.id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
  const updated = db.prepare(`SELECT id, email, full_name, phone, role, preferred_lang, preferred_theme FROM users WHERE id = ?`).get(req.user.id);
  res.json({ user: updated });
});

router.post('/change-password', requireAuth, (req, res) => {
  const db = getDb();
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password) {
    return res.status(400).json({
      error: 'Current password and new password are required',
      error_ar: 'كلمة المرور الحالية والجديدة مطلوبتان',
    });
  }
  if (String(new_password).length < 8) {
    return res.status(400).json({
      error: 'New password must be at least 8 characters',
      error_ar: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل',
    });
  }
  const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(String(current_password), user.password_hash)) {
    return res.status(401).json({
      error: 'Current password is incorrect',
      error_ar: 'كلمة المرور الحالية غير صحيحة',
    });
  }
  const hash = bcrypt.hashSync(String(new_password), 10);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(hash, req.user.id);
  res.json({ updated: true });
});

module.exports = router;
