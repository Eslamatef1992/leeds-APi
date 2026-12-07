const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const requireAdmin = require('../middleware/auth');
const { asyncH, httpError } = require('../utils');

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

router.post('/login', loginLimiter, asyncH(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw httpError(400, 'Email and password are required');
  const [[admin]] = await db.query('SELECT * FROM admins WHERE email = ?', [email]);
  if (!admin || !(await bcrypt.compare(password, admin.password_hash))) throw httpError(401, 'Invalid credentials');
  const token = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role: admin.role || 'editor' }, process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
  res.json({ token, admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role || 'editor' } });
}));

router.get('/me', requireAdmin, asyncH(async (req, res) => {
  const [[a]] = await db.query('SELECT id, name, email, role FROM admins WHERE id = ?', [req.admin.id]);
  if (!a) throw httpError(401, 'Account no longer exists');
  res.json({ admin: a });
}));

router.put('/password', requireAdmin, asyncH(async (req, res) => {
  const { current_password, new_password } = req.body || {};
  if (!new_password || new_password.length < 8) throw httpError(400, 'New password must be at least 8 characters');
  const [[admin]] = await db.query('SELECT * FROM admins WHERE id = ?', [req.admin.id]);
  if (!admin || !(await bcrypt.compare(current_password || '', admin.password_hash))) throw httpError(401, 'Current password is wrong');
  await db.query('UPDATE admins SET password_hash = ? WHERE id = ?', [await bcrypt.hash(new_password, 12), admin.id]);
  res.json({ ok: true });
}));

module.exports = router;
