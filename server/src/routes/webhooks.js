const express = require('express');
const { getDb } = require('../db/connection');
const { sha256, safeEqualHex } = require('../utils/security');
const { stageRows } = require('../services/importService');

const router = express.Router();

// POST /api/feeds/ingest/:targetType
// Authenticated via X-Sayarti-Api-Key (and optional X-Sayarti-Signature HMAC-SHA256)
router.post('/ingest/:targetType', (req, res) => {
  const db = getDb();
  const targetType = String(req.params.targetType || '').trim();
  if (!['vehicles', 'spare_parts', 'supplier_offers', 'service_centers'].includes(targetType)) {
    return res.status(400).json({ error: 'Unsupported targetType' });
  }

  const apiKey = req.headers['x-sayarti-api-key'];
  if (!apiKey) return res.status(401).json({ error: 'Missing X-Sayarti-Api-Key header' });

  const keyHash = sha256(apiKey);
  const feed = db.prepare('SELECT * FROM supplier_api_feeds WHERE api_key_hash = ? AND is_active = 1').get(keyHash);
  if (!feed) return res.status(401).json({ error: 'Invalid or revoked API key' });

  // Optional HMAC signature verification if feed has an hmac_secret_hash stored
  const sigHeader = req.headers['x-sayarti-signature'];
  if (feed.hmac_secret_hash && sigHeader) {
    const computed = sha256(JSON.stringify(req.body || {}) + feed.hmac_secret_hash);
    if (!safeEqualHex(String(sigHeader), computed)) {
      return res.status(401).json({ error: 'Invalid payload signature' });
    }
  }

  const rows = Array.isArray(req.body?.rows) ? req.body.rows : (Array.isArray(req.body) ? req.body : []);
  if (!rows.length) {
    return res.status(400).json({ error: 'JSON payload must include a non-empty rows array' });
  }

  const actingSupplier = feed.supplier_id
    ? db.prepare('SELECT * FROM suppliers WHERE id = ?').get(feed.supplier_id)
    : null;

  try {
    const staged = stageRows({
      db,
      uploadedBy: actingSupplier ? actingSupplier.user_id : null,
      targetType,
      fileName: `api_feed_${feed.id}_${Date.now()}.json`,
      fileFormat: 'json_feed',
      dataSource: req.body?.data_source || `api_feed:${feed.feed_name}`,
      sourceUrl: feed.endpoint_url || null,
      rows,
      actingSupplier,
    });
    db.prepare(`UPDATE supplier_api_feeds SET last_sync_at = datetime('now'), last_sync_status = ? WHERE id = ?`)
      .run(`staged:${staged.batch_id}`, feed.id);
    res.status(202).json({ staged: true, feed_id: feed.id, ...staged });
  } catch (err) {
    db.prepare(`UPDATE supplier_api_feeds SET last_sync_at = datetime('now'), last_sync_status = ? WHERE id = ?`)
      .run(`error:${err.message}`, feed.id);
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
