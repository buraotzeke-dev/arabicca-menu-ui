const express = require('express');
const multer = require('multer');
const { requireAdmin } = require('../middleware/auth');
const { queryAll, queryOne, runSql, saveDb } = require('../database');
const router = express.Router();

// Multer stores upload in memory buffer
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// List lua versions
router.get('/', requireAdmin, (req, res) => {
  const versions = queryAll('SELECT id, version, filename, file_size, changelog, is_active, uploaded_at FROM lua_versions ORDER BY id DESC');
  res.json({ versions });
});

// Upload new lua version
router.post('/upload', requireAdmin, upload.single('lua_file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const { version } = req.body;
  if (!version) return res.status(400).json({ error: 'Version required' });

  const fileContent = req.file.buffer.toString('utf-8');
  const changelog = req.body.changelog || '';

  // Deactivate all current versions
  runSql('UPDATE lua_versions SET is_active = 0');

  // Insert new version with content in DB
  runSql('INSERT INTO lua_versions (version, filename, file_content, file_size, changelog, is_active) VALUES (?, ?, ?, ?, ?, 1)',
    [version, req.file.originalname, fileContent, req.file.size, changelog]);

  saveDb();
  res.json({ success: true, version });
});

// Set active version
router.post('/:id/activate', requireAdmin, (req, res) => {
  const ver = queryOne('SELECT id FROM lua_versions WHERE id = ?', [req.params.id]);
  if (!ver) return res.status(404).json({ error: 'Version not found' });

  runSql('UPDATE lua_versions SET is_active = 0');
  runSql('UPDATE lua_versions SET is_active = 1 WHERE id = ?', [req.params.id]);
  saveDb();
  res.json({ success: true });
});

// Delete lua version
router.delete('/:id', requireAdmin, (req, res) => {
  const result = runSql('DELETE FROM lua_versions WHERE id = ?', [req.params.id]);
  if (result.changes === 0) return res.status(404).json({ error: 'Version not found' });
  saveDb();
  res.json({ success: true });
});

module.exports = router;
