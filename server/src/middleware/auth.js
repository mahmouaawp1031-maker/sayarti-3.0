const { getDb } = require('../db/connection');
const { verifyToken } = require('../utils/security');

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

function hydrateUser(payload) {
  const db = getDb();
  const user = db.prepare(`
    SELECT id, email, full_name, phone, role, preferred_lang, preferred_theme, is_active, created_at, updated_at
    FROM users WHERE id = ?
  `).get(payload.sub);
  if (!user || !user.is_active) return null;
  if (user.role === 'supplier') {
    user.supplier = db.prepare('SELECT id, business_name_en, business_name_ar, governorate, verification_status FROM suppliers WHERE user_id = ?').get(user.id) || null;
  }
  if (user.role === 'service_center') {
    user.service_center = db.prepare('SELECT id, name_en, name_ar, governorate, verification_status FROM service_centers WHERE user_id = ?').get(user.id) || null;
  }
  return user;
}

function optionalAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = verifyToken(token);
    req.user = hydrateUser(payload);
  } catch {
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required', error_ar: 'يجب تسجيل الدخول أولاً' });
  }
  try {
    const payload = verifyToken(token);
    const user = hydrateUser(payload);
    if (!user) {
      return res.status(401).json({ error: 'Session invalid or account disabled', error_ar: 'الجلسة غير صالحة أو الحساب موقوف' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token', error_ar: 'انتهت صلاحية الجلسة، يُرجى تسجيل الدخول مجدداً' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          error: 'Insufficient permissions for this action',
          error_ar: 'ليس لديك صلاحية للقيام بهذا الإجراء',
        });
      }
      next();
    });
  };
}

module.exports = { optionalAuth, requireAuth, requireRole };
