const jwt = require('jsonwebtoken');

module.exports = function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.admin = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
};

/** Only super admins (checked against the database, so a role change applies at once). */
module.exports.requireSuper = async function requireSuper(req, res, next) {
  try {
    const db = require('../db');
    const [[a]] = await db.query('SELECT role FROM admins WHERE id = ?', [req.admin.id]);
    if (!a || a.role !== 'super') return res.status(403).json({ error: 'Only a super admin can do this' });
    next();
  } catch (e) { next(e); }
};
