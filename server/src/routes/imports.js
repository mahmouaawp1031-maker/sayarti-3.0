const express = require('express');
const multer = require('multer');
const { getDb } = require('../db/connection');
const { requireAuth, requireRole } = require('../middleware/auth');
const { generateTemplateBuffer, parseUploadedFile, stageRows, applyApprovedBatch } = require('../services/importService');
const { safeJsonParse } = require('../utils/validation');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Download UTF-8 CSV or XLSX template
router.get('/templates/:targetType', (req, res) => {
  try {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    const file = generateTemplateBuffer(req.params.targetType, format);
    res.setHeader('Content-Type', file.mime);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.buffer);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Upload CSV/XLSX into staging review queue
router.post('/upload', requireAuth, upload.single('file'), (req, res) => {
  const db = getDb();
  const targetType = String(req.body?.target_type || '').trim();
  const dataSource = String(req.body?.data_source || '').trim() || 'manual_csv_excel';
  const sourceUrl = req.body?.source_url || null;

  if (!req.file) return res.status(400).json({ error: 'File upload is required', error_ar: 'يرجى إرفاق ملف CSV أو Excel' });

  let actingSupplier = null;
  if (req.user.role === 'admin') {
    if (!['vehicles', 'spare_parts', 'supplier_offers', 'service_centers'].includes(targetType)) {
      return res.status(400).json({ error: 'Invalid target_type' });
    }
  } else if (req.user.role === 'supplier') {
    if (targetType !== 'supplier_offers') {
      return res.status(403).json({ error: 'Suppliers can only upload supplier_offers batches', error_ar: 'يمكن للموردين رفع ملفات عروض الأسعار فقط' });
    }
    actingSupplier = db.prepare('SELECT * FROM suppliers WHERE user_id = ?').get(req.user.id);
    if (!actingSupplier) return res.status(404).json({ error: 'Supplier profile missing' });
  } else {
    return res.status(403).json({ error: 'Insufficient permissions for imports' });
  }

  try {
    const parsed = parseUploadedFile(req.file.buffer, req.file.originalname);
    if (!parsed.rows.length) {
      return res.status(400).json({ error: 'Uploaded file contains no data rows', error_ar: 'الملف المرفوع لا يحتوي على صفوف بيانات' });
    }
    const result = stageRows({
      db,
      uploadedBy: req.user.id,
      targetType,
      fileName: req.file.originalname,
      fileFormat: parsed.format,
      dataSource,
      sourceUrl,
      rows: parsed.rows,
      actingSupplier,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: `Failed to parse file: ${err.message}`, error_ar: `فشل قراءة الملف: ${err.message}` });
  }
});

// List batches (Admin sees all; Supplier sees own)
router.get('/batches', requireAuth, (req, res) => {
  const db = getDb();
  if (req.user.role === 'admin') {
    const batches = db.prepare(`
      SELECT b.*, u.full_name AS uploader_name, u.email AS uploader_email
      FROM import_batches b
      LEFT JOIN users u ON u.id = b.uploaded_by
      ORDER BY b.created_at DESC
    `).all();
    return res.json({ batches });
  }
  if (req.user.role === 'supplier') {
    const batches = db.prepare(`
      SELECT * FROM import_batches WHERE uploaded_by = ? ORDER BY created_at DESC
    `).all(req.user.id);
    return res.json({ batches });
  }
  res.status(403).json({ error: 'Insufficient permissions' });
});

// Get batch details + row validation breakdown
router.get('/batches/:id', requireAuth, (req, res) => {
  const db = getDb();
  const batch = db.prepare(`
    SELECT b.*, u.full_name AS uploader_name, u.email AS uploader_email
    FROM import_batches b
    LEFT JOIN users u ON u.id = b.uploaded_by
    WHERE b.id = ?
  `).get(Number(req.params.id));
  if (!batch) return res.status(404).json({ error: 'Batch not found' });
  if (req.user.role !== 'admin' && batch.uploaded_by !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const rows = db.prepare('SELECT * FROM import_rows WHERE batch_id = ? ORDER BY row_number ASC LIMIT 200').all(batch.id)
    .map((r) => ({
      ...r,
      raw: safeJsonParse(r.raw_json, {}),
      normalized: safeJsonParse(r.normalized_json, {}),
      errors: safeJsonParse(r.errors_json, []),
      missing_fields: safeJsonParse(r.missing_fields_json, []),
    }));
  res.json({ batch, rows });
});

// Admin approve/reject batch atomically
router.post('/batches/:id/review', requireRole('admin'), (req, res) => {
  const db = getDb();
  const { decision, duplicateStrategy = 'skip', review_notes = '' } = req.body || {};
  if (!['approve', 'reject'].includes(decision)) {
    return res.status(400).json({ error: 'decision must be approve or reject' });
  }
  try {
    const result = applyApprovedBatch({
      db,
      batchId: Number(req.params.id),
      adminId: req.user.id,
      decision,
      duplicateStrategy: duplicateStrategy === 'update_existing' ? 'update_existing' : 'skip',
      reviewNotes: review_notes,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
