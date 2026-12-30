const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

let cachedSecret = null;

function getJwtSecret() {
  if (cachedSecret) return cachedSecret;
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    cachedSecret = process.env.JWT_SECRET.trim();
    return cachedSecret;
  }
  const secretPath = path.resolve(
    path.dirname(process.env.DB_PATH || path.resolve(__dirname, '../../../data/sayarti.db')),
    '.jwt_secret'
  );
  fs.mkdirSync(path.dirname(secretPath), { recursive: true });
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return cachedSecret;
    }
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  cachedSecret = generated;
  return cachedSecret;
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function generateApiKey() {
  const raw = 'syr_' + crypto.randomBytes(24).toString('hex');
  return { raw, prefix: raw.slice(0, 12), hash: sha256(raw) };
}

function safeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

module.exports = { getJwtSecret, signToken, verifyToken, sha256, generateApiKey, safeEqualHex };
