// Attribute lists (dropdowns) and the product column each one fills.
const { FAMILY, familyOf } = require('./colors');

const TYPES = {
  model: 'model', size: 'size', thickness: 'thickness', color_family: 'color_family', color: 'color',
  finish: 'finish', body_type: 'body_type', cut: 'cut', effect: 'effect', roughness: 'roughness', faces: 'faces',
};

const AR = {
  TRAVERTINE: 'ترافرتين', STONE: 'حجر', 'CROSS CUT': 'قطع عرضي', CONCRETE: 'خرسانة', WOOD: 'خشب', MARBLE: 'رخام', CEMENT: 'أسمنت',
  IVORY: 'عاجي', MIEL: 'عسلي', BEIGE: 'بيج', SAND: 'رملي', BLUE: 'أزرق', BONE: 'عظمي', WHITE: 'أبيض', BLANCO: 'أبيض ناصع', GREIGE: 'رمادي بيج',
  CANVAS: 'كانفاس', LIGHT: 'فاتح', OAK: 'بلوط', TAUPE: 'توب', MOKA: 'موكا', NOGAL: 'جوزي', GREY: 'رمادي', GRAY: 'رمادي', BLACK: 'أسود',
  ANTHRACITE: 'فحمي', CREAM: 'كريمي', BROWN: 'بني', GREEN: 'أخضر',
  MT: 'مطفي', PL: 'لامع', LP: 'نصف لامع', SG: 'شبه لامع', GL: 'لامع جداً',
  PORCELAIN: 'بورسلان', CERAMIC: 'سيراميك', RECT: 'مشطوف (ريكتفايد)', NON_RECT: 'عادي',
};
const EN = { MT: 'Matt', PL: 'Polished', LP: 'Lappato', SG: 'Semi-gloss', GL: 'Gloss', RECT: 'Rectified' };
const HEX = { // same swatches the website used before lists existed
  IVORY: '#e8dfcb', MIEL: '#c79f68', BEIGE: '#d4c09f', SAND: '#cbb690', BLUE: '#6f8ba1', BONE: '#e2d9c6',
  WHITE: '#efede8', BLANCO: '#ebe5da', GREIGE: '#b5ada1', CANVAS: '#d0c3ab', LIGHT: '#d6bd96', OAK: '#ae8353',
  TAUPE: '#8d7e6f', MOKA: '#6a4c39', NOGAL: '#5b3e2c', GREY: '#9a9a98', GRAY: '#9a9a98', BLACK: '#2b2b2c',
  ANTHRACITE: '#3d3d3f', CREAM: '#e9e0c9', BROWN: '#6e5038', GREEN: '#6b7a5a',
};
const title = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Add every value already used by products to the lists (keeps existing entries untouched). */
async function seedFromProducts(conn) {
  let added = 0;
  for (const [type, col] of Object.entries(TYPES)) {
    const [rows] = await conn.query(`SELECT DISTINCT \`${col}\` v FROM products WHERE \`${col}\` IS NOT NULL AND \`${col}\` <> '' ORDER BY v`);
    if (type === 'size' || type === 'thickness') {
      const nums = (x) => String(x).split(/x/i).map(Number);
      rows.sort((a, b) => { const [a1, a2] = nums(a.v), [b1, b2] = nums(b.v); return a1 * (a2 || 1) - b1 * (b2 || 1) || a1 - b1; });
    }
    let n = 0;
    for (const { v } of rows) {
      const value = String(v);
      const up = value.toUpperCase();
      const parent = type === 'color' ? (FAMILY[up] || familyOf(value)) : null;
      const en = type === 'size' ? value.replace(/x/i, ' × ') + ' cm' : type === 'thickness' ? `${value} mm` : EN[up] || (type === 'roughness' ? value : title(value));
      const ar = type === 'size' ? value.replace(/x/i, ' × ') + ' سم' : type === 'thickness' ? `${value} مم` : AR[up] || en;
      const hex = type === 'color' || type === 'color_family' ? HEX[up] || null : null;
      const [r] = await conn.query('INSERT IGNORE INTO attributes (type, value, label_en, label_ar, parent, hex, sort_order) VALUES (?,?,?,?,?,?,?)',
        [type, value, en, ar, parent, hex, ++n * 10]);
      added += r.affectedRows;
    }
  }
  // make sure every colour family a shade points to exists
  const [fams] = await conn.query("SELECT DISTINCT parent FROM attributes WHERE type='color' AND parent IS NOT NULL");
  for (const { parent } of fams) {
    const up = parent.toUpperCase();
    const [r] = await conn.query("INSERT IGNORE INTO attributes (type, value, label_en, label_ar, hex, sort_order) VALUES ('color_family',?,?,?,?,999)",
      [parent, title(parent), AR[up] || title(parent), HEX[up] || null]);
    added += r.affectedRows;
  }
  return added;
}

module.exports = { TYPES, seedFromProducts };
