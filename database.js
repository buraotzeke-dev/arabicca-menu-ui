const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.resolve(process.env.DB_PATH || './arabicca.db');

let db;

async function initDb() {
  const SQL = await initSqlJs();

  // Load existing DB file or create new
  if (fs.existsSync(DB_PATH)) {
    const buffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON');

  db.run(`
    CREATE TABLE IF NOT EXISTS license_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('lifetime','daily','monthly')),
      macho_auth TEXT DEFAULT NULL,
      hwid TEXT DEFAULT NULL,
      status TEXT NOT NULL DEFAULT 'unused' CHECK(status IN ('unused','active','expired','revoked')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      activated_at DATETIME DEFAULT NULL,
      expires_at DATETIME DEFAULT NULL,
      last_used DATETIME DEFAULT NULL,
      note TEXT DEFAULT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS lua_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL,
      filename TEXT NOT NULL,
      file_content TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      changelog TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 0,
      uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS access_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      license_key TEXT NOT NULL,
      macho_auth TEXT,
      action TEXT NOT NULL,
      ip TEXT,
      success INTEGER NOT NULL DEFAULT 0,
      reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run('CREATE INDEX IF NOT EXISTS idx_keys_key ON license_keys(key)');
  db.run('CREATE INDEX IF NOT EXISTS idx_keys_macho ON license_keys(macho_auth)');
  db.run('CREATE INDEX IF NOT EXISTS idx_keys_status ON license_keys(status)');
  db.run('CREATE INDEX IF NOT EXISTS idx_lua_active ON lua_versions(is_active)');
  db.run('CREATE INDEX IF NOT EXISTS idx_logs_created ON access_logs(created_at)');

  saveDb();
  console.log('Database initialized at', DB_PATH);
  return db;
}

function saveDb() {
  if (!db) return;
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_PATH, buffer);
}

// Auto-save every 30 seconds
setInterval(() => { saveDb(); }, 30000);

// Save on exit
process.on('exit', () => { saveDb(); });
process.on('SIGINT', () => { saveDb(); process.exit(); });
process.on('SIGTERM', () => { saveDb(); process.exit(); });

// Helper: run a query that returns rows
function queryAll(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

// Helper: run a query that returns one row
function queryOne(sql, params = []) {
  const rows = queryAll(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

// Helper: run an insert/update/delete
function runSql(sql, params = []) {
  db.run(sql, params);
  saveDb();
  return { changes: db.getRowsModified(), lastInsertRowid: null };
}

module.exports = { initDb, queryAll, queryOne, runSql, saveDb };
