// Public catalogue endpoints
const router = require('express').Router();
const db = require('../db');
const { asyncH, httpError } = require('../utils');

// Fields safe to expose publicly (factory / reference code stay internal)
const PUBLIC_COLS = `p.id, p.code, p.model, p.slug, p.size, p.color, p.color_family, p.finish, p.body_type, p.cut,
  p.effect, p.thickness, p.roughness, p.faces, p.description, p.description_ar, p.cover_image, p.featured, p.sort_order,
  p.image_3d, p.image_floor, p.pack_unit, p.box_pieces, p.box_m2, p.box_weight, p.pallet_boxes, p.pallet_weight`;

const FILTERS = ['size', 'color', 'finish', 'body_type', 'cut', 'effect', 'roughness', 'model'];

function buildWhere(q) {
  const where = ["p.status = 'published'"];
  const params = [];
  if (q.search) {
    const term = `%${String(q.search).trim()}%`;
    where.push('(p.model LIKE ? OR p.code LIKE ? OR p.color LIKE ? OR p.effect LIKE ? OR p.size LIKE ? OR p.description LIKE ? OR p.description_ar LIKE ?)');
    params.push(term, term, term, term, term, term, term);
  }
  // Colour: a family (e.g. BEIGE) or individual shades; either matches (OR)
  const fams = String(q.color_family || '').split(',').map((v) => v.trim()).filter(Boolean);
  const shades = String(q.color || '').split(',').map((v) => v.trim()).filter(Boolean);
  if (fams.length || shades.length) {
    const parts = [];
    if (fams.length) { parts.push(`p.color_family IN (${fams.map(() => '?').join(',')})`); params.push(...fams); }
    if (shades.length) { parts.push(`p.color IN (${shades.map(() => '?').join(',')})`); params.push(...shades); }
    where.push(`(${parts.join(' OR ')})`);
  }
  for (const f of FILTERS) {
    if (f === 'color') continue;
    if (q[f]) {
      const values = String(q[f]).split(',').map((v) => v.trim()).filter(Boolean);
      if (values.length) {
        where.push(`p.${f} IN (${values.map(() => '?').join(',')})`);
        params.push(...values);
      }
    }
  }
  if (q.featured === '1') where.push('p.featured = 1');
  return { sql: where.join(' AND '), params };
}

// Default: product names A to Z (series, then colour, then size)
const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  code: 'CAST(p.code AS UNSIGNED) DESC',
  model_desc: 'p.model DESC, p.color DESC, p.size DESC',
  default: 'p.model ASC, p.color ASC, p.size ASC',
};

router.get('/', asyncH(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 24));
  const { sql, params } = buildWhere(req.query);
  const order = SORTS[req.query.sort] || SORTS.default;

  const [[{ total }]] = await db.query(`SELECT COUNT(*) total FROM products p WHERE ${sql}`, params);
  const [rows] = await db.query(
    `SELECT ${PUBLIC_COLS} FROM products p WHERE ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]
  );
  res.json({ data: rows, page, limit, total, pages: Math.ceil(total / limit) });
}));

// Distinct values for every filter, with counts
router.get('/filters', asyncH(async (req, res) => {
  const out = {};
  for (const f of FILTERS) {
    const [rows] = await db.query(
      `SELECT p.${f} AS value, COUNT(*) AS count, MIN(COALESCE(a.sort_order, 99999)) AS o FROM products p
       LEFT JOIN attributes a ON a.type = ? AND a.value = p.${f}
       WHERE p.status='published' AND p.${f} IS NOT NULL AND p.${f} <> ''
       GROUP BY p.${f} ORDER BY o, p.${f}`, [f]
    );
    rows.forEach((r) => delete r.o);
    out[f] = rows;
  }
  // Colour families with their shades
  const [fam] = await db.query(
    `SELECT COALESCE(p.color_family, p.color) family, p.color, COUNT(*) count,
       MIN(COALESCE(af.sort_order, 99999)) fo, MIN(COALESCE(ac.sort_order, 99999)) co
     FROM products p
     LEFT JOIN attributes af ON af.type = 'color_family' AND af.value = COALESCE(p.color_family, p.color)
     LEFT JOIN attributes ac ON ac.type = 'color' AND ac.value = p.color
     WHERE p.status='published' AND p.color IS NOT NULL AND p.color <> ''
     GROUP BY family, p.color ORDER BY fo, family, co, p.color`);
  const groups = {};
  for (const r of fam) {
    groups[r.family] = groups[r.family] || { value: r.family, count: 0, shades: [] };
    groups[r.family].count += r.count;
    groups[r.family].shades.push({ value: r.color, count: r.count });
  }
  out.color_family = Object.values(groups);
  res.json(out);
}));

router.get('/:slug', asyncH(async (req, res) => {
  const [[product]] = await db.query(
    `SELECT ${PUBLIC_COLS} FROM products p WHERE (p.slug = ? OR p.code = ?) AND p.status='published'`,
    [req.params.slug, req.params.slug]
  );
  if (!product) throw httpError(404, 'Product not found');

  const [images] = await db.query(
    'SELECT id, url, kind FROM product_images WHERE product_id = ? ORDER BY sort_order, id', [product.id]);
  const [downloads] = await db.query(
    'SELECT id, title, title_ar, category, file_url FROM downloads WHERE product_id = ? ORDER BY sort_order, id', [product.id]);
  // Other sizes / colours of the same series
  const [variants] = await db.query(
    `SELECT ${PUBLIC_COLS} FROM products p WHERE p.model = ? AND p.id <> ? AND p.status='published' ORDER BY p.color, p.size`,
    [product.model, product.id]);
  const [related] = await db.query(
    `SELECT ${PUBLIC_COLS} FROM products p WHERE p.effect = ? AND p.model <> ? AND p.status='published' ORDER BY p.model, p.color, p.size LIMIT 4`,
    [product.effect, product.model]);

  res.json({ ...product, images, downloads, variants, related });
}));

module.exports = router;
