// Public non-product endpoints: downloads, settings, contact form
const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const db = require('../db');
const { asyncH, httpError } = require('../utils');
const { syncMap } = require('../maps');

router.get('/downloads', asyncH(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (req.query.category) { where += ' AND d.category = ?'; params.push(req.query.category); }
  const [rows] = await db.query(
    `SELECT d.id, d.title, d.title_ar, d.category, d.file_url, d.cover_image, d.product_id,
            p.slug AS product_slug, p.model AS product_model
     FROM downloads d LEFT JOIN products p ON p.id = d.product_id
     WHERE ${where} ORDER BY d.sort_order, d.id DESC`, params);
  res.json(rows);
}));

// Dropdown lists with English/Arabic labels (used by the website for names, order and swatches)
router.get('/attributes', asyncH(async (req, res) => {
  const [rows] = await db.query('SELECT type, value, label_en, label_ar, parent, hex, sort_order FROM attributes ORDER BY type, sort_order, value');
  const out = {};
  for (const r of rows) (out[r.type] = out[r.type] || []).push(r);
  res.set('Cache-Control', 'public, max-age=60');
  res.json(out);
}));

router.get('/settings', asyncH(async (req, res) => {
  try { await syncMap(db); } catch (err) { console.error('map', err.message); } // picks up a changed map link however it was saved
  const [rows] = await db.query('SELECT `key`, `value` FROM settings');
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}));

const contactLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.post('/messages', contactLimiter, asyncH(async (req, res) => {
  const { name, email, phone, subject, message, product_id } = req.body || {};
  if (!name || !message || (!email && !phone)) throw httpError(400, 'Name, message and an email or phone are required');
  if (String(message).length > 5000) throw httpError(400, 'Message too long');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, 'Invalid email');
  await db.query(
    'INSERT INTO messages (name, email, phone, subject, message, product_id) VALUES (?,?,?,?,?,?)',
    [String(name).slice(0, 120), email || null, phone ? String(phone).slice(0, 40) : null,
     subject ? String(subject).slice(0, 190) : null, String(message), product_id || null]);
  res.status(201).json({ ok: true });
}));

module.exports = router;
