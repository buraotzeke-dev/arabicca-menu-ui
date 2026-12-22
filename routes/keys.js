const express = require('express');
const crypto = require('crypto');
const { requireAdmin } = require('../middleware/auth');
const { queryAll, queryOne, runSql } = require('../database');
const router = express.Router();

function generateKey() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const segments = [];
  for (let s = 0; s < 4; s++) {
    let seg = '';
    for (let i = 0; i < 4; i++) {
      seg += chars[crypto.randomInt(chars.length)];
    }
    segments.push(seg);
  }
  return 'ARAB-' + segments.join('-');
}

// List all keys
router.get('/', requireAdmin, (req, res) => {
  const { status, type, search, page = 1, limit = 50 } = req.query;
  let query = 'SELECT * FROM license_keys WHERE 1=1';
  const params = [];

  if (status) { query += ' AND status = ?'; params.push(status); }
  if (type) { query += ' AND type = ?'; params.push(type); }
  if (search) { query += ' AND (key LIKE ? OR macho_auth LIKE ? OR note LIKE ?)'; params.push(`%${search}%`, `%${search}%`, `%${search}%`); }

  const countRow = queryOne(query.replace('SELECT *', 'SELECT COUNT(*) as total'), params);
  const offset = (page - 1) * limit;
  query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(Number(limit), offset);

  const keys = queryAll(query, params);

  res.json({
    keys,
    total: countRow.total,
    page: Number(page),
    pages: Math.ceil(countRow.total / limit)
  });
});

// Generate keys
router.post('/generate', requireAdmin, (req, res) => {
  const { type, count = 1, note = '' } = req.body;
  if (!['lifetime', 'daily', 'monthly'].includes(type)) {
    return res.status(400).json({ error: 'Type must be lifetime, daily, or monthly' });
  }

  const num = Math.min(Math.max(Number(count), 1), 100);
  const generated = [];

  for (let i = 0; i < num; i++) {
    let key;
    let attempts = 0;
    do {
      key = generateKey();
      attempts++;
    } while (attempts < 10 && queryOne('SELECT 1 as x FROM license_keys WHERE key = ?', [key]));

    runSql('INSERT INTO license_keys (key, type, note) VALUES (?, ?, ?)', [key, type, note]);
    generated.push({ key, type });
  }

  res.json({ success: true, keys: generated });
});

// Revoke a key
router.post('/:id/revoke', requireAdmin, (req, res) => {
  const result = runSql('UPDATE license_keys SET status = ? WHERE id = ?', ['revoked', req.params.id]);
  if (result.changes === 0) return res.status(404).json({ error: 'Key not found' });
  res.json({ success: true });
});

// Reactivate a revoked key
router.post('/:id/reactivate', requireAdmin, (req, res) => {
  const key = queryOne('SELECT * FROM license_keys WHERE id = ?', [req.params.id]);
  if (!key) return res.status(404).json({ error: 'Key not found' });

  const newStatus = key.macho_auth ? 'active' : 'unused';
  runSql('UPDATE license_keys SET status = ? WHERE id = ?', [newStatus, req.params.id]);
  res.json({ success: true });
});

// Delete a key
router.delete('/:id', requireAdmin, (req, res) => {
  const result = runSql('DELETE FROM license_keys WHERE id = ?', [req.params.id]);
  if (result.changes === 0) return res.status(404).json({ error: 'Key not found' });
  res.json({ success: true });
});

// Unbind a key
router.post('/:id/unbind', requireAdmin, (req, res) => {
  const result = runSql('UPDATE license_keys SET macho_auth = NULL, hwid = NULL, status = ?, activated_at = NULL, expires_at = NULL WHERE id = ?', ['unused', req.params.id]);
  if (result.changes === 0) return res.status(404).json({ error: 'Key not found' });
  res.json({ success: true });
});

// Stats
router.get('/stats', requireAdmin, (req, res) => {
  const total = queryOne('SELECT COUNT(*) as c FROM license_keys').c;
  const active = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE status = 'active'").c;
  const unused = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE status = 'unused'").c;
  const revoked = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE status = 'revoked'").c;
  const expired = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE status = 'expired'").c;
  const lifetime = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE type = 'lifetime'").c;
  const daily = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE type = 'daily'").c;
  const monthly = queryOne("SELECT COUNT(*) as c FROM license_keys WHERE type = 'monthly'").c;
  const todayLogs = queryOne("SELECT COUNT(*) as c FROM access_logs WHERE date(created_at) = date('now')").c;

  res.json({ total, active, unused, revoked, expired, lifetime, daily, monthly, todayLogs });
});

// Recent logs
router.get('/logs', requireAdmin, (req, res) => {
  const logs = queryAll('SELECT * FROM access_logs ORDER BY created_at DESC LIMIT 100');
  res.json({ logs });
});

module.exports = router;
