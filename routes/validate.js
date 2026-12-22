const express = require('express');
const { requireApiKey } = require('../middleware/auth');
const { queryAll, queryOne, runSql } = require('../database');
const router = express.Router();

function checkExpiry(key) {
  if (key.status === 'active' && key.expires_at) {
    const now = new Date();
    const expires = new Date(key.expires_at);
    if (now > expires) {
      runSql("UPDATE license_keys SET status = 'expired' WHERE id = ?", [key.id]);
      return true;
    }
  }
  return false;
}

function calcExpiry(type) {
  const now = new Date();
  switch (type) {
    case 'daily':
      return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    case 'monthly':
      return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    case 'lifetime':
    default:
      return null;
  }
}

function logAccess(licenseKey, machoAuth, action, ip, success, reason) {
  runSql('INSERT INTO access_logs (license_key, macho_auth, action, ip, success, reason) VALUES (?, ?, ?, ?, ?, ?)',
    [licenseKey, machoAuth, action, ip, success ? 1 : 0, reason]);
}

// === VALIDATE + DOWNLOAD LUA ===
router.post('/validate', requireApiKey, (req, res) => {
  const { license_key, macho_auth } = req.body;
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

  if (!license_key || !macho_auth) {
    return res.status(400).json({ success: false, error: 'Missing license_key or macho_auth' });
  }

  const key = queryOne('SELECT * FROM license_keys WHERE key = ?', [license_key]);

  if (!key) {
    logAccess(license_key, macho_auth, 'validate', ip, false, 'Key not found');
    return res.status(403).json({ success: false, error: 'Invalid license key' });
  }

  if (key.status === 'revoked') {
    logAccess(license_key, macho_auth, 'validate', ip, false, 'Key revoked');
    return res.status(403).json({ success: false, error: 'License key has been revoked' });
  }

  if (key.status === 'expired' || checkExpiry(key)) {
    logAccess(license_key, macho_auth, 'validate', ip, false, 'Key expired');
    return res.status(403).json({ success: false, error: 'License key has expired' });
  }

  // Key is unused — bind it
  if (key.status === 'unused') {
    const expires = calcExpiry(key.type);
    runSql(`
      UPDATE license_keys
      SET macho_auth = ?, status = 'active', activated_at = CURRENT_TIMESTAMP, expires_at = ?, last_used = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [macho_auth, expires, key.id]);

    logAccess(license_key, macho_auth, 'activate', ip, true, 'Key activated and bound');
  }
  // Key is active — check binding
  else if (key.status === 'active') {
    if (key.macho_auth !== macho_auth) {
      logAccess(license_key, macho_auth, 'validate', ip, false, 'Auth mismatch');
      return res.status(403).json({ success: false, error: 'This key is bound to another user' });
    }

    runSql('UPDATE license_keys SET last_used = CURRENT_TIMESTAMP WHERE id = ?', [key.id]);
    logAccess(license_key, macho_auth, 'validate', ip, true, 'Valid');
  }

  // Serve the active lua from database
  const luaVersion = queryOne('SELECT * FROM lua_versions WHERE is_active = 1 ORDER BY id DESC LIMIT 1');

  if (!luaVersion || !luaVersion.file_content) {
    return res.json({ success: true, error: 'No lua version available', lua: null, version: null });
  }

  res.json({
    success: true,
    version: luaVersion.version,
    lua: luaVersion.file_content,
    type: key.type,
    expires_at: key.expires_at
  });
});

// === KEY INFO ===
router.post('/info', requireApiKey, (req, res) => {
  const { license_key } = req.body;

  if (!license_key) {
    return res.status(400).json({ error: 'Missing license_key' });
  }

  const key = queryOne('SELECT type, status, expires_at FROM license_keys WHERE key = ?', [license_key]);

  if (!key) {
    return res.status(404).json({ error: 'Key not found' });
  }

  checkExpiry(key);
  res.json({ type: key.type, status: key.status, expires_at: key.expires_at });
});

module.exports = router;
