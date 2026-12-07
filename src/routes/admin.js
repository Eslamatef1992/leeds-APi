// Authenticated admin endpoints
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../db');
const upload = require('../middleware/upload');
const { asyncH, httpError, productSlug } = require('../utils');
const { familyOf } = require('../colors');
const { requireSuper } = require('../middleware/auth');
const { TYPES } = require('../attributes');
const { normalizeMap } = require('../maps');

/** Colour family for a shade: from the colour list first, then the built-in map. */
async function familyFor(color) {
  if (!color) return null;
  const [[a]] = await db.query("SELECT parent FROM attributes WHERE type = 'color' AND value = ?", [color]);
  return (a && a.parent) || familyOf(color);
}

const PRODUCT_FIELDS = ['code', 'model', 'size', 'color', 'color_family', 'finish', 'body_type', 'cut', 'effect', 'thickness',
  'roughness', 'faces', 'factory', 'reference_code', 'description', 'description_ar', 'cover_image', 'featured', 'status', 'sort_order',
  'pack_unit', 'box_pieces', 'box_m2', 'box_weight', 'pallet_boxes', 'pallet_weight'];

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k] === '' ? null : obj[k]]));

// ---------- Dashboard ----------
router.get('/stats', asyncH(async (req, res) => {
  const [[p]] = await db.query("SELECT COUNT(*) total, SUM(status='published') published, SUM(featured=1) featured FROM products");
  const [[d]] = await db.query('SELECT COUNT(*) total FROM downloads');
  const [[m]] = await db.query('SELECT COUNT(*) total, SUM(is_read=0) unread FROM messages');
  const [byEffect] = await db.query('SELECT effect label, COUNT(*) count FROM products GROUP BY effect ORDER BY count DESC');
  res.json({
    products: { total: p.total, published: Number(p.published || 0), featured: Number(p.featured || 0) },
    downloads: d.total, messages: { total: m.total, unread: Number(m.unread || 0) }, byEffect,
  });
}));

// ---------- Uploads ----------
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) throw httpError(400, 'No file uploaded');
  res.status(201).json({ url: `/uploads/${req.file.filename}`, name: req.file.originalname, size: req.file.size });
});

// ---------- Products ----------
router.get('/products', asyncH(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (req.query.search) {
    const t = `%${req.query.search}%`;
    where += ' AND (model LIKE ? OR code LIKE ? OR color LIKE ? OR factory LIKE ? OR reference_code LIKE ?)';
    params.push(t, t, t, t, t);
  }
  if (req.query.status) { where += ' AND status = ?'; params.push(req.query.status); }
  const [rows] = await db.query(`SELECT p.*, (SELECT COUNT(*) FROM product_images i WHERE i.product_id = p.id) AS image_count
    FROM products p WHERE ${where} ORDER BY model, color, size`, params);
  res.json(rows);
}));

router.get('/products/:id', asyncH(async (req, res) => {
  const [[product]] = await db.query('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!product) throw httpError(404, 'Product not found');
  const [images] = await db.query('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [product.id]);
  const [downloads] = await db.query('SELECT * FROM downloads WHERE product_id = ? ORDER BY sort_order, id', [product.id]);
  res.json({ ...product, images, downloads });
}));

router.post('/products', asyncH(async (req, res) => {
  const data = pick(req.body || {}, PRODUCT_FIELDS);
  if (!data.code || !data.model) throw httpError(400, 'Code and model are required');
  data.slug = productSlug(data);
  if (!data.color_family) data.color_family = await familyFor(data.color);
  const [r] = await db.query('INSERT INTO products SET ?', [data]);
  res.status(201).json({ id: r.insertId, slug: data.slug });
}));

router.put('/products/:id', asyncH(async (req, res) => {
  const data = pick(req.body || {}, PRODUCT_FIELDS);
  const [[current]] = await db.query('SELECT * FROM products WHERE id = ?', [req.params.id]);
  if (!current) throw httpError(404, 'Product not found');
  data.slug = productSlug({ ...current, ...data });
  if (data.color_family === null || (data.color && !current.color_family && data.color_family === undefined)) data.color_family = await familyFor(data.color || current.color);
  await db.query('UPDATE products SET ? WHERE id = ?', [data, req.params.id]);
  res.json({ ok: true, slug: data.slug });
}));

router.delete('/products/:id', asyncH(async (req, res) => {
  await db.query('DELETE FROM products WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

/* Images: several can be added at once; the cover (3D texture / card photo) is one of them. */
router.post('/products/:id/images', asyncH(async (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [{ url: body.url, kind: body.kind }];
  if (!items.length || items.some((i) => !i || !i.url)) throw httpError(400, 'url is required');
  const id = req.params.id;
  const [[prod]] = await db.query('SELECT cover_image FROM products WHERE id = ?', [id]);
  if (!prod) throw httpError(404, 'Product not found');
  const [[{ next }]] = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM product_images WHERE product_id = ?', [id]);
  const ids = [];
  for (const [n, it] of items.entries()) {
    const kind = it.kind === 'ambience' ? 'ambience' : 'gallery';
    const [r] = await db.query('INSERT INTO product_images (product_id, url, kind, sort_order) VALUES (?,?,?,?)', [id, it.url, kind, next + n]);
    ids.push(r.insertId);
  }
  const first = items.find((i) => i.kind !== 'ambience');
  if (!prod.cover_image && first) await db.query('UPDATE products SET cover_image = ? WHERE id = ?', [first.url, id]);
  res.status(201).json({ ids });
}));

router.put('/products/:id/images/order', asyncH(async (req, res) => {
  const ids = (req.body && req.body.ids) || [];
  for (const [n, imageId] of ids.entries()) {
    await db.query('UPDATE product_images SET sort_order = ? WHERE id = ? AND product_id = ?', [n + 1, imageId, req.params.id]);
  }
  res.json({ ok: true });
}));

router.patch('/products/:id/images/:imageId', asyncH(async (req, res) => {
  const kind = req.body && req.body.kind === 'ambience' ? 'ambience' : 'gallery';
  await db.query('UPDATE product_images SET kind = ? WHERE id = ? AND product_id = ?', [kind, req.params.imageId, req.params.id]);
  res.json({ ok: true });
}));

router.put('/products/:id/cover', asyncH(async (req, res) => {
  await db.query('UPDATE products SET cover_image = ? WHERE id = ?', [(req.body && req.body.url) || null, req.params.id]);
  res.json({ ok: true });
}));

router.delete('/products/:id/images/:imageId', asyncH(async (req, res) => {
  const id = req.params.id;
  const [[img]] = await db.query('SELECT url FROM product_images WHERE id = ? AND product_id = ?', [req.params.imageId, id]);
  await db.query('DELETE FROM product_images WHERE id = ? AND product_id = ?', [req.params.imageId, id]);
  if (img) {
    const [[prod]] = await db.query('SELECT cover_image FROM products WHERE id = ?', [id]);
    if (prod && prod.cover_image === img.url) {
      const [[nextImg]] = await db.query("SELECT url FROM product_images WHERE product_id = ? AND kind = 'gallery' ORDER BY sort_order, id LIMIT 1", [id]);
      await db.query('UPDATE products SET cover_image = ? WHERE id = ?', [nextImg ? nextImg.url : null, id]);
    }
  }
  res.json({ ok: true });
}));

// ---------- Downloads ----------
const DL_FIELDS = ['title', 'title_ar', 'category', 'file_url', 'cover_image', 'product_id', 'sort_order'];

router.get('/downloads', asyncH(async (req, res) => {
  const [rows] = await db.query(
    `SELECT d.*, p.model product_model, p.code product_code FROM downloads d
     LEFT JOIN products p ON p.id = d.product_id ORDER BY d.sort_order, d.id DESC`);
  res.json(rows);
}));
router.post('/downloads', asyncH(async (req, res) => {
  const data = pick(req.body || {}, DL_FIELDS);
  if (!data.title || !data.file_url) throw httpError(400, 'Title and file are required');
  const [r] = await db.query('INSERT INTO downloads SET ?', [data]);
  res.status(201).json({ id: r.insertId });
}));
router.put('/downloads/:id', asyncH(async (req, res) => {
  await db.query('UPDATE downloads SET ? WHERE id = ?', [pick(req.body || {}, DL_FIELDS), req.params.id]);
  res.json({ ok: true });
}));
router.delete('/downloads/:id', asyncH(async (req, res) => {
  await db.query('DELETE FROM downloads WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Messages ----------
router.get('/messages', asyncH(async (req, res) => {
  const [rows] = await db.query(
    `SELECT m.*, p.model product_model, p.code product_code FROM messages m
     LEFT JOIN products p ON p.id = m.product_id ORDER BY m.created_at DESC`);
  res.json(rows);
}));
router.put('/messages/:id', asyncH(async (req, res) => {
  await db.query('UPDATE messages SET is_read = ? WHERE id = ?', [req.body?.is_read ? 1 : 0, req.params.id]);
  res.json({ ok: true });
}));
router.delete('/messages/:id', asyncH(async (req, res) => {
  await db.query('DELETE FROM messages WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Settings ----------
// About and Contact page content can only be changed by a super admin.
const SUPER_KEYS = /^(about_|contact_|opening_hours|map_|hero_)/;
router.put('/settings', asyncH(async (req, res, next) => {
  let entries = Object.entries(req.body || {}).filter(([k]) => /^[a-z0-9_]{1,80}$/.test(k));
  if (entries.some(([k]) => SUPER_KEYS.test(k))) {
    const [[a]] = await db.query('SELECT role FROM admins WHERE id = ?', [req.admin.id]);
    if (!a || a.role !== 'super') {
      // editors may still save the other settings; About keys are ignored unless unchanged
      const [cur] = await db.query('SELECT `key`, `value` FROM settings');
      const now = Object.fromEntries(cur.map((r) => [r.key, r.value]));
      if (entries.some(([k, v]) => SUPER_KEYS.test(k) && String(v ?? '') !== String(now[k] ?? ''))) throw httpError(403, 'Only a super admin can edit the About and Contact pages');
      entries = entries.filter(([k]) => !SUPER_KEYS.test(k));
    }
  }
  // A Google Maps link (any format) becomes an embeddable map and a directions link
  const mapIn = entries.find(([k]) => k === 'map_embed_url');
  if (mapIn) {
    const [[prev]] = await db.query("SELECT `value` FROM settings WHERE `key` = 'map_embed_url'");
    const [[have]] = await db.query("SELECT `value` FROM settings WHERE `key` = 'map_embed'");
    if (String(mapIn[1] ?? '') !== String(prev?.value ?? '') || !have) {
      const m = await normalizeMap(mapIn[1]);
      entries = entries.filter(([k]) => k !== 'map_embed' && k !== 'map_directions');
      entries.push(['map_embed', m.map_embed], ['map_directions', m.map_directions]);
    }
  }
  for (const [k, v] of entries) {
    await db.query('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
      [k, v == null ? null : String(v)]);
  }
  res.json({ ok: true });
}));

// ---------- Dropdown lists (super admin) ----------
router.get('/attributes', asyncH(async (req, res) => {
  const [rows] = await db.query('SELECT * FROM attributes ORDER BY type, sort_order, value');
  // how many products use each value
  const usage = {};
  for (const [type, col] of Object.entries(TYPES)) {
    const [u] = await db.query(`SELECT \`${col}\` v, COUNT(*) n FROM products GROUP BY \`${col}\``);
    usage[type] = Object.fromEntries(u.map((r) => [String(r.v), r.n]));
  }
  res.json(rows.map((r) => ({ ...r, products: (usage[r.type] || {})[r.value] || 0 })));
}));

const ATTR_FIELDS = ['type', 'value', 'label_en', 'label_ar', 'parent', 'hex', 'sort_order'];
const cleanAttr = (body) => {
  const d = pick(body || {}, ATTR_FIELDS);
  if (d.value != null) d.value = String(d.value).trim();
  if (d.sort_order != null) d.sort_order = Number(d.sort_order) || 0;
  return d;
};

router.post('/attributes', requireSuper, asyncH(async (req, res) => {
  const d = cleanAttr(req.body);
  if (!TYPES[d.type]) throw httpError(400, 'Unknown list');
  if (!d.value) throw httpError(400, 'Value is required');
  if (d.sort_order == null) {
    const [[m]] = await db.query('SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM attributes WHERE type = ?', [d.type]);
    d.sort_order = m.n;
  }
  try {
    const [r] = await db.query('INSERT INTO attributes SET ?', [d]);
    res.status(201).json({ id: r.insertId });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw httpError(409, 'This value already exists in the list');
    throw e;
  }
}));

router.put('/attributes/:id', requireSuper, asyncH(async (req, res) => {
  const [[cur]] = await db.query('SELECT * FROM attributes WHERE id = ?', [req.params.id]);
  if (!cur) throw httpError(404, 'Not found');
  const d = cleanAttr(req.body); delete d.type;
  if (d.value === '') throw httpError(400, 'Value is required');
  try { await db.query('UPDATE attributes SET ? WHERE id = ?', [d, cur.id]); } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw httpError(409, 'This value already exists in the list');
    throw e;
  }
  const col = TYPES[cur.type];
  // renaming a value renames it on every product that uses it
  if (d.value && d.value !== cur.value) {
    await db.query(`UPDATE products SET \`${col}\` = ? WHERE \`${col}\` = ?`, [d.value, cur.value]);
    if (cur.type === 'color_family') await db.query("UPDATE attributes SET parent = ? WHERE type = 'color' AND parent = ?", [d.value, cur.value]);
    if (cur.type === 'size' || cur.type === 'color' || cur.type === 'model') {
      const [ps] = await db.query(`SELECT * FROM products WHERE \`${col}\` = ?`, [d.value]);
      for (const p of ps) await db.query('UPDATE products SET slug = ? WHERE id = ?', [productSlug(p), p.id]);
    }
  }
  // moving a shade to another family moves its products too
  if (cur.type === 'color' && d.parent !== undefined && d.parent !== cur.parent) {
    await db.query('UPDATE products SET color_family = ? WHERE color = ?', [d.parent || null, d.value || cur.value]);
  }
  res.json({ ok: true });
}));

router.delete('/attributes/:id', requireSuper, asyncH(async (req, res) => {
  const [[cur]] = await db.query('SELECT * FROM attributes WHERE id = ?', [req.params.id]);
  if (!cur) return res.json({ ok: true });
  const col = TYPES[cur.type];
  const [[{ n }]] = await db.query(`SELECT COUNT(*) n FROM products WHERE \`${col}\` = ?`, [cur.value]);
  if (n) throw httpError(409, `Used by ${n} product(s). Change those products first.`);
  if (cur.type === 'color_family') {
    const [[{ k }]] = await db.query("SELECT COUNT(*) k FROM attributes WHERE type = 'color' AND parent = ?", [cur.value]);
    if (k) throw httpError(409, `${k} colour(s) belong to this family. Move them first.`);
  }
  await db.query('DELETE FROM attributes WHERE id = ?', [cur.id]);
  res.json({ ok: true });
}));

// ---------- Admin users ----------
router.get('/admins', requireSuper, asyncH(async (req, res) => {
  const [rows] = await db.query('SELECT id, name, email, role, created_at FROM admins ORDER BY id');
  res.json(rows);
}));
router.post('/admins', requireSuper, asyncH(async (req, res) => {
  const { name, email, password } = req.body || {};
  const role = (req.body || {}).role === 'super' ? 'super' : 'editor';
  if (!name || !email || !password || password.length < 8) throw httpError(400, 'Name, email and an 8+ character password are required');
  const [r] = await db.query('INSERT INTO admins (name, email, password_hash, role) VALUES (?,?,?,?)',
    [name, email, await bcrypt.hash(password, 12), role]);
  res.status(201).json({ id: r.insertId });
}));
router.put('/admins/:id/role', requireSuper, asyncH(async (req, res) => {
  if (Number(req.params.id) === req.admin.id) throw httpError(400, 'You cannot change your own role');
  const role = (req.body || {}).role === 'super' ? 'super' : 'editor';
  await db.query('UPDATE admins SET role = ? WHERE id = ?', [role, req.params.id]);
  res.json({ ok: true });
}));
router.delete('/admins/:id', requireSuper, asyncH(async (req, res) => {
  if (Number(req.params.id) === req.admin.id) throw httpError(400, 'You cannot delete your own account');
  await db.query('DELETE FROM admins WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

module.exports = router;
