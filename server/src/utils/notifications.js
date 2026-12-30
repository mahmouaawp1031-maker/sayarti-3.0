const { getDb } = require('../db/connection');

function createNotification({ userId, type, titleEn, titleAr, bodyEn, bodyAr, linkPath = null }, db = getDb()) {
  if (!userId) return;
  db.prepare(`
    INSERT INTO notifications (user_id, type, title_en, title_ar, body_en, body_ar, link_path)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, type, titleEn, titleAr, bodyEn, bodyAr, linkPath);
}

function notifyAdmins({ type, titleEn, titleAr, bodyEn, bodyAr, linkPath = '/dashboard/admin' }, db = getDb()) {
  const admins = db.prepare(`SELECT id FROM users WHERE role = 'admin' AND is_active = 1`).all();
  for (const a of admins) {
    createNotification({ userId: a.id, type, titleEn, titleAr, bodyEn, bodyAr, linkPath }, db);
  }
}

module.exports = { createNotification, notifyAdmins };
