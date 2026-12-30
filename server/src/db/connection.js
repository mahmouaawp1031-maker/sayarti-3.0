const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

let dbInstance = null;

function resolveDbPath() {
  const configured = process.env.DB_PATH;
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
  }
  return path.resolve(__dirname, '../../../data/sayarti.db');
}

function getDb() {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  dbInstance = new Database(dbPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');
  return dbInstance;
}

function runMigrations(db = getDb()) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(sql);

  // Safe idempotent column migration for existing databases
  const supplierCols = db.prepare('PRAGMA table_info(suppliers)').all().map((c) => c.name);
  if (!supplierCols.includes('latitude')) {
    db.exec('ALTER TABLE suppliers ADD COLUMN latitude REAL');
  }
  if (!supplierCols.includes('longitude')) {
    db.exec('ALTER TABLE suppliers ADD COLUMN longitude REAL');
  }

  return db;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = { getDb, runMigrations, closeDb, resolveDbPath };
