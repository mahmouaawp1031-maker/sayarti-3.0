const express = require('express');
const { getDb } = require('../db/connection');
const { requireAuth, requireRole } = require('../middleware/auth');
const { createNotification } = require('../utils/notifications');
const { safeJsonParse, toNullableInt, toNullableNumber } = require('../utils/validation');

const router = express.Router();

// --- MY CARS (Customer Digital Garage) ---
router.get('/my-cars', requireAuth, (req, res) => {
  const db = getDb();
  const cars = db.prepare(`
    SELECT c.*, b.name_en AS brand_name_en, b.name_ar AS brand_name_ar,
           m.name_en AS model_name_en, m.name_ar AS model_name_ar,
           t.trim_name_en, t.trim_name_ar
    FROM customer_cars c
    LEFT JOIN car_brands b ON b.id = c.brand_id
    LEFT JOIN car_models m ON m.id = c.model_id
    LEFT JOIN car_trims t ON t.id = c.trim_id
    WHERE c.user_id = ?
    ORDER BY c.created_at DESC
  `).all(req.user.id);
  res.json({ cars });
});

router.post('/my-cars', requireAuth, (req, res) => {
  const db = getDb();
  const b = req.body || {};
  const r = db.prepare(`
    INSERT INTO customer_cars (user_id, brand_id, model_id, trim_id, custom_make, custom_model, year, plate_number, vin, current_mileage_km, color, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id, toNullableInt(b.brand_id), toNullableInt(b.model_id), toNullableInt(b.trim_id),
    b.custom_make || null, b.custom_model || null, toNullableInt(b.year),
    b.plate_number || null, b.vin ? String(b.vin).toUpperCase() : null,
    toNullableInt(b.current_mileage_km), b.color || null, b.notes || null
  );
  res.status(201).json({ car: db.prepare('SELECT * FROM customer_cars WHERE id = ?').get(Number(r.lastInsertRowid)) });
});

router.delete('/my-cars/:id', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM customer_cars WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ deleted: true });
});

// --- MAINTENANCE REQUESTS ---
router.get('/requests', requireAuth, (req, res) => {
  const db = getDb();
  let rows = [];
  if (req.user.role === 'customer') {
    rows = db.prepare(`
      SELECT r.*, sc.name_en AS preferred_center_name_en, sc.name_ar AS preferred_center_name_ar
      FROM maintenance_requests r
      LEFT JOIN service_centers sc ON sc.id = r.preferred_service_center_id
      WHERE r.customer_id = ?
      ORDER BY r.created_at DESC
    `).all(req.user.id);
  } else if (req.user.role === 'service_center') {
    const center = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
    if (center) {
      rows = db.prepare(`
        SELECT r.*, u.full_name AS customer_name, u.phone AS customer_phone
        FROM maintenance_requests r
        JOIN users u ON u.id = r.customer_id
        WHERE r.preferred_service_center_id = ?
           OR (r.preferred_service_center_id IS NULL AND r.governorate = ? AND r.status IN ('open', 'quoted'))
           OR EXISTS (SELECT 1 FROM service_quotations q WHERE q.request_id = r.id AND q.service_center_id = ?)
        ORDER BY r.created_at DESC
      `).all(center.id, center.governorate, center.id);
    }
  } else if (req.user.role === 'admin') {
    rows = db.prepare(`
      SELECT r.*, u.full_name AS customer_name, u.email AS customer_email
      FROM maintenance_requests r
      JOIN users u ON u.id = r.customer_id
      ORDER BY r.created_at DESC
    `).all();
  }

  const qStmt = db.prepare(`
    SELECT q.*, sc.name_en AS center_name_en, sc.name_ar AS center_name_ar, sc.phone AS center_phone, sc.governorate AS center_governorate
    FROM service_quotations q
    JOIN service_centers sc ON sc.id = q.service_center_id
    WHERE q.request_id = ?
    ORDER BY q.created_at DESC
  `);
  const uStmt = db.prepare('SELECT * FROM repair_updates WHERE request_id = ? ORDER BY created_at DESC');

  const requests = rows.map((r) => ({
    ...r,
    quotations: qStmt.all(r.id).map((q) => ({ ...q, items: safeJsonParse(q.items_json, []) })),
    repair_updates: uStmt.all(r.id),
  }));

  res.json({ requests });
});

router.post('/requests', requireAuth, (req, res) => {
  const db = getDb();
  const { customer_car_id, vehicle_label, preferred_service_center_id, governorate, service_type, description, preferred_date } = req.body || {};
  if (!vehicle_label || !governorate || !service_type || !description) {
    return res.status(400).json({ error: 'Vehicle, governorate, service type, and description are required', error_ar: 'السيارة والمحافظة ونوع الخدمة والوصف مطلوبون' });
  }
  const r = db.prepare(`
    INSERT INTO maintenance_requests (customer_id, customer_car_id, vehicle_label, preferred_service_center_id, governorate, service_type, description, preferred_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
  `).run(
    req.user.id, toNullableInt(customer_car_id), String(vehicle_label).trim(),
    toNullableInt(preferred_service_center_id), governorate, service_type,
    String(description).trim(), preferred_date || null
  );
  const reqId = Number(r.lastInsertRowid);

  // Notify targeted center or verified centers in the same governorate
  const centers = preferred_service_center_id
    ? db.prepare(`SELECT user_id FROM service_centers WHERE id = ? AND verification_status = 'verified'`).all(Number(preferred_service_center_id))
    : db.prepare(`SELECT user_id FROM service_centers WHERE governorate = ? AND verification_status = 'verified'`).all(governorate);
  for (const c of centers) {
    createNotification({
      userId: c.user_id,
      type: 'maintenance_request',
      titleEn: `New maintenance request (#${reqId})`,
      titleAr: `طلب صيانة جديد (#${reqId})`,
      bodyEn: `${vehicle_label} — ${service_type} (${governorate})`,
      bodyAr: `${vehicle_label} — ${service_type} (${governorate})`,
      linkPath: '/dashboard/service-center?tab=requests',
    }, db);
  }

  res.status(201).json({ request: db.prepare('SELECT * FROM maintenance_requests WHERE id = ?').get(reqId) });
});

// Service Center submits quotation
router.post('/requests/:id/quotations', requireRole('service_center'), (req, res) => {
  const db = getDb();
  const center = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
  if (!center) return res.status(404).json({ error: 'Service center profile not found' });
  const mreq = db.prepare('SELECT * FROM maintenance_requests WHERE id = ?').get(Number(req.params.id));
  if (!mreq) return res.status(404).json({ error: 'Maintenance request not found' });

  const { labor_cost_egp = 0, parts_cost_egp = 0, estimated_days = 1, items = [], notes_en, notes_ar, appointment_datetime } = req.body || {};
  const labor = toNullableNumber(labor_cost_egp) || 0;
  const parts = toNullableNumber(parts_cost_egp) || 0;
  const total = Math.round((labor + parts) * 100) / 100;

  let quoteId;
  const tx = db.transaction(() => {
    const r = db.prepare(`
      INSERT INTO service_quotations (request_id, service_center_id, labor_cost_egp, parts_cost_egp, total_cost_egp, estimated_days, items_json, notes_en, notes_ar, appointment_datetime, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(mreq.id, center.id, labor, parts, total, toNullableInt(estimated_days) || 1, JSON.stringify(items), notes_en || null, notes_ar || null, appointment_datetime || null);
    quoteId = Number(r.lastInsertRowid);
    if (mreq.status === 'open') {
      db.prepare(`UPDATE maintenance_requests SET status = 'quoted', updated_at = datetime('now') WHERE id = ?`).run(mreq.id);
    }
  });
  tx();

  createNotification({
    userId: mreq.customer_id,
    type: 'quotation_received',
    titleEn: `New quotation received (${total} EGP)`,
    titleAr: `وصلك عرض سعر جديد (${total} ج.م)`,
    bodyEn: `${center.name_en} quoted your request #${mreq.id}.`,
    bodyAr: `أرسل ${center.name_ar} عرض سعر لطلب الصيانة #${mreq.id}.`,
    linkPath: '/dashboard/customer?tab=requests',
  }, db);

  res.status(201).json({ quotation: db.prepare('SELECT * FROM service_quotations WHERE id = ?').get(quoteId) });
});

// Customer accepts/rejects quotation
router.post('/quotations/:id/respond', requireRole('customer'), (req, res) => {
  const db = getDb();
  const { decision } = req.body || {};
  if (!['accept', 'reject'].includes(decision)) return res.status(400).json({ error: 'decision must be accept or reject' });

  const q = db.prepare(`
    SELECT q.*, r.customer_id, sc.user_id AS center_user_id, sc.name_en AS center_name_en, sc.name_ar AS center_name_ar
    FROM service_quotations q
    JOIN maintenance_requests r ON r.id = q.request_id
    JOIN service_centers sc ON sc.id = q.service_center_id
    WHERE q.id = ?
  `).get(Number(req.params.id));
  if (!q || q.customer_id !== req.user.id) return res.status(404).json({ error: 'Quotation not found' });

  const tx = db.transaction(() => {
    if (decision === 'accept') {
      db.prepare(`UPDATE service_quotations SET status = 'accepted', updated_at = datetime('now') WHERE id = ?`).run(q.id);
      db.prepare(`UPDATE service_quotations SET status = 'rejected', updated_at = datetime('now') WHERE request_id = ? AND id != ?`).run(q.request_id, q.id);
      db.prepare(`UPDATE maintenance_requests SET status = 'accepted', preferred_service_center_id = ?, updated_at = datetime('now') WHERE id = ?`).run(q.service_center_id, q.request_id);
    } else {
      db.prepare(`UPDATE service_quotations SET status = 'rejected', updated_at = datetime('now') WHERE id = ?`).run(q.id);
    }
  });
  tx();

  createNotification({
    userId: q.center_user_id,
    type: 'quotation_response',
    titleEn: `Quotation ${decision}ed (#${q.request_id})`,
    titleAr: decision === 'accept' ? `تم قبول عرض السعر (#${q.request_id})` : `تم رفض عرض السعر (#${q.request_id})`,
    bodyEn: `${req.user.full_name} ${decision}ed your quotation of ${q.total_cost_egp} EGP.`,
    bodyAr: `${req.user.full_name} قام ب${decision === 'accept' ? 'قبول' : 'رفض'} عرض السعر بقيمة ${q.total_cost_egp} ج.م.`,
    linkPath: '/dashboard/service-center?tab=requests',
  }, db);

  res.json({ status: decision === 'accept' ? 'accepted' : 'rejected' });
});

// Service Center adds repair update / additional cost approval request
router.post('/requests/:id/updates', requireRole('service_center'), (req, res) => {
  const db = getDb();
  const center = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
  const mreq = db.prepare('SELECT * FROM maintenance_requests WHERE id = ?').get(Number(req.params.id));
  if (!mreq) return res.status(404).json({ error: 'Request not found' });

  const { status_stage = 'repairing', note_en, note_ar, additional_cost_egp, additional_cost_reason } = req.body || {};
  const extra = toNullableNumber(additional_cost_egp);
  const hasExtra = extra !== null && extra > 0;

  const r = db.prepare(`
    INSERT INTO repair_updates (request_id, service_center_id, status_stage, note_en, note_ar, additional_cost_egp, additional_cost_reason, additional_cost_status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    mreq.id, center.id, hasExtra ? 'awaiting_extra_approval' : status_stage,
    note_en || null, note_ar || null, hasExtra ? extra : null,
    additional_cost_reason || null, hasExtra ? 'pending' : 'none'
  );

  db.prepare(`UPDATE maintenance_requests SET status = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(hasExtra ? 'awaiting_extra_approval' : 'in_progress', mreq.id);

  createNotification({
    userId: mreq.customer_id,
    type: hasExtra ? 'extra_cost_approval' : 'repair_update',
    titleEn: hasExtra ? `Approval needed: +${extra} EGP` : `Repair update (#${mreq.id})`,
    titleAr: hasExtra ? `موافقة مطلوبة على تكلفة إضافية: +${extra} ج.م` : `تحديث حالة الإصلاح (#${mreq.id})`,
    bodyEn: hasExtra ? (additional_cost_reason || note_en || 'Additional work requested') : (note_en || status_stage),
    bodyAr: hasExtra ? (additional_cost_reason || note_ar || 'مطلوب موافقتك على أعمال إضافية') : (note_ar || status_stage),
    linkPath: '/dashboard/customer?tab=requests',
  }, db);

  res.status(201).json({ update: db.prepare('SELECT * FROM repair_updates WHERE id = ?').get(Number(r.lastInsertRowid)) });
});

// Customer approves/rejects additional cost
router.post('/updates/:id/approve-cost', requireRole('customer'), (req, res) => {
  const db = getDb();
  const { decision } = req.body || {};
  if (!['approve', 'reject'].includes(decision)) return res.status(400).json({ error: 'decision must be approve or reject' });

  const upd = db.prepare(`
    SELECT u.*, r.customer_id, sc.user_id AS center_user_id
    FROM repair_updates u
    JOIN maintenance_requests r ON r.id = u.request_id
    JOIN service_centers sc ON sc.id = u.service_center_id
    WHERE u.id = ?
  `).get(Number(req.params.id));
  if (!upd || upd.customer_id !== req.user.id) return res.status(404).json({ error: 'Update not found' });

  const newStatus = decision === 'approve' ? 'approved' : 'rejected';
  const tx = db.transaction(() => {
    db.prepare(`UPDATE repair_updates SET additional_cost_status = ? WHERE id = ?`).run(newStatus, upd.id);
    db.prepare(`UPDATE maintenance_requests SET status = 'in_progress', updated_at = datetime('now') WHERE id = ?`).run(upd.request_id);
  });
  tx();

  createNotification({
    userId: upd.center_user_id,
    type: 'extra_cost_decision',
    titleEn: `Additional cost ${newStatus} (#${upd.request_id})`,
    titleAr: newStatus === 'approved' ? `تمت الموافقة على التكلفة الإضافية (#${upd.request_id})` : `تم رفض التكلفة الإضافية (#${upd.request_id})`,
    bodyEn: `${upd.additional_cost_egp} EGP — ${upd.additional_cost_reason || ''}`,
    bodyAr: `${upd.additional_cost_egp} ج.م — ${upd.additional_cost_reason || ''}`,
    linkPath: '/dashboard/service-center?tab=requests',
  }, db);

  res.json({ additional_cost_status: newStatus });
});

// Service Center marks job complete -> auto-generates bilingual Invoice + Maintenance History entry
router.post('/requests/:id/complete', requireRole('service_center'), (req, res) => {
  const db = getDb();
  const center = db.prepare('SELECT * FROM service_centers WHERE user_id = ?').get(req.user.id);
  const mreq = db.prepare('SELECT * FROM maintenance_requests WHERE id = ?').get(Number(req.params.id));
  if (!mreq) return res.status(404).json({ error: 'Request not found' });

  const acceptedQuote = db.prepare(`SELECT * FROM service_quotations WHERE request_id = ? AND service_center_id = ? AND status = 'accepted'`).get(mreq.id, center.id);
  const approvedExtras = db.prepare(`SELECT * FROM repair_updates WHERE request_id = ? AND additional_cost_status = 'approved'`).all(mreq.id);
  const subtotal = acceptedQuote ? acceptedQuote.total_cost_egp : 0;
  const extrasSum = approvedExtras.reduce((acc, e) => acc + (e.additional_cost_egp || 0), 0);
  const total = Math.round((subtotal + extrasSum) * 100) / 100;

  const lineItems = [];
  if (acceptedQuote) {
    lineItems.push({ label_en: 'Approved Labor Cost', label_ar: 'تكلفة المصنعية المعتمدة', amount_egp: acceptedQuote.labor_cost_egp });
    lineItems.push({ label_en: 'Approved Parts Cost', label_ar: 'تكلفة قطع الغيار المعتمدة', amount_egp: acceptedQuote.parts_cost_egp });
  }
  for (const e of approvedExtras) {
    lineItems.push({ label_en: `Approved Extra: ${e.additional_cost_reason || 'Additional work'}`, label_ar: `بند إضافي معتمد: ${e.additional_cost_reason || 'أعمال إضافية'}`, amount_egp: e.additional_cost_egp });
  }

  const invoiceNumber = `SYR-${new Date().getFullYear()}-${String(mreq.id).padStart(4, '0')}-${Date.now().toString().slice(-4)}`;
  const { summary_en, summary_ar, mileage_km } = req.body || {};
  let invoiceId;
  const tx = db.transaction(() => {
    db.prepare(`UPDATE maintenance_requests SET status = 'completed', updated_at = datetime('now') WHERE id = ?`).run(mreq.id);
    const inv = db.prepare(`
      INSERT INTO invoices (invoice_number, request_id, customer_id, service_center_id, line_items_json, subtotal_egp, additional_approved_egp, total_egp, currency, payment_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EGP', 'unpaid')
    `).run(invoiceNumber, mreq.id, mreq.customer_id, center.id, JSON.stringify(lineItems), subtotal, extrasSum, total);
    invoiceId = Number(inv.lastInsertRowid);

    db.prepare(`
      INSERT INTO maintenance_history (customer_id, customer_car_id, request_id, service_center_name, service_date, mileage_km, summary_en, summary_ar, total_cost_egp, parts_replaced_json)
      VALUES (?, ?, ?, ?, date('now'), ?, ?, ?, ?, ?)
    `).run(
      mreq.customer_id, mreq.customer_car_id, mreq.id, center.name_en,
      toNullableInt(mileage_km),
      summary_en || `${mreq.service_type}: ${mreq.description}`,
      summary_ar || `${mreq.service_type}: ${mreq.description}`,
      total, JSON.stringify(lineItems)
    );
  });
  tx();

  createNotification({
    userId: mreq.customer_id,
    type: 'invoice_issued',
    titleEn: `Service completed — Invoice ${invoiceNumber}`,
    titleAr: `تم إتمام الصيانة — فاتورة ${invoiceNumber}`,
    bodyEn: `Total: ${total} EGP. View your invoice and updated maintenance history.`,
    bodyAr: `الإجمالي: ${total} ج.م. يمكنك عرض الفاتورة وسجل الصيانة المحدّث.`,
    linkPath: '/dashboard/customer?tab=invoices',
  }, db);

  res.json({ completed: true, invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId) });
});

// Maintenance history & invoices
router.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const history = db.prepare('SELECT * FROM maintenance_history WHERE customer_id = ? ORDER BY service_date DESC, id DESC').all(req.user.id)
    .map((h) => ({ ...h, parts_replaced: safeJsonParse(h.parts_replaced_json, []) }));
  res.json({ history });
});

router.get('/invoices', requireAuth, (req, res) => {
  const db = getDb();
  let invoices = [];
  if (req.user.role === 'customer') {
    invoices = db.prepare(`
      SELECT inv.*, sc.name_en AS center_name_en, sc.name_ar AS center_name_ar, sc.phone AS center_phone, r.vehicle_label
      FROM invoices inv
      JOIN service_centers sc ON sc.id = inv.service_center_id
      JOIN maintenance_requests r ON r.id = inv.request_id
      WHERE inv.customer_id = ?
      ORDER BY inv.issued_at DESC
    `).all(req.user.id);
  } else if (req.user.role === 'service_center') {
    const center = db.prepare('SELECT id FROM service_centers WHERE user_id = ?').get(req.user.id);
    invoices = db.prepare(`
      SELECT inv.*, u.full_name AS customer_name, u.phone AS customer_phone, r.vehicle_label
      FROM invoices inv
      JOIN users u ON u.id = inv.customer_id
      JOIN maintenance_requests r ON r.id = inv.request_id
      WHERE inv.service_center_id = ?
      ORDER BY inv.issued_at DESC
    `).all(center ? center.id : -1);
  } else if (req.user.role === 'admin') {
    invoices = db.prepare(`
      SELECT inv.*, u.full_name AS customer_name, sc.name_en AS center_name_en, r.vehicle_label
      FROM invoices inv
      JOIN users u ON u.id = inv.customer_id
      JOIN service_centers sc ON sc.id = inv.service_center_id
      JOIN maintenance_requests r ON r.id = inv.request_id
      ORDER BY inv.issued_at DESC
    `).all();
  }
  res.json({ invoices: invoices.map((i) => ({ ...i, line_items: safeJsonParse(i.line_items_json, []) })) });
});

router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const notifications = db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50').all(req.user.id);
  res.json({ notifications, unread_count: notifications.filter((n) => !n.is_read).length });
});

router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
  res.json({ read: true });
});

module.exports = router;
