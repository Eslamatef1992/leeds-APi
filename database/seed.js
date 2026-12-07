// Seeds the catalogue from products.json (taken from LEEDS PRODUCTS LIST 1.pdf),
// default site settings, and the first admin account. Safe to re-run.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { productSlug } = require('../src/utils');
const rows = require('./products.json');

const COLS = ['code', 'model', 'size', 'color', 'finish', 'body_type', 'cut', 'effect', 'thickness', 'roughness', 'faces', 'factory', 'reference_code'];

const SETTINGS = {
  site_name: 'Leeds Ceramic',
  hero_title: 'Surfaces shaped by nature',
  hero_subtitle: 'Large-format porcelain in stone, travertine, concrete and wood effects, curated for Kuwait.',
  about_title: 'About Leeds Ceramic',
  about_text: 'Leeds Ceramic brings carefully selected porcelain tiles from leading European factories to homes and projects across Kuwait. From grand 120x280 slabs to warm wood planks, every surface is chosen for its texture, durability and timeless character.',
  contact_phone: '',
  contact_whatsapp: '',
  contact_email: 'info@leedskw.com',
  contact_address: 'Kuwait',
  opening_hours: '',
  instagram_url: '',
  facebook_url: '',
  tiktok_url: '',
  map_embed_url: '',
};

(async () => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });

  let n = 0;
  for (const r of rows) {
    const p = Object.fromEntries(COLS.map((c, i) => [c, r[i] === '' ? null : r[i]]));
    p.slug = productSlug(p);
    p.featured = ['319', '318', '313', '322', '311', '293'].includes(p.code) ? 1 : 0;
    const [res] = await db.query('INSERT IGNORE INTO products SET ?', [p]);
    n += res.affectedRows;
  }
  console.log(`Products inserted: ${n} (existing codes skipped)`);

  for (const [k, v] of Object.entries(SETTINGS)) {
    await db.query('INSERT IGNORE INTO settings (`key`, `value`) VALUES (?, ?)', [k, v]);
  }

  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const [[exists]] = await db.query('SELECT id FROM admins WHERE email = ?', [ADMIN_EMAIL]);
    if (!exists) {
      await db.query('INSERT INTO admins (name, email, password_hash) VALUES (?,?,?)',
        [ADMIN_NAME || 'Admin', ADMIN_EMAIL, await bcrypt.hash(ADMIN_PASSWORD, 12)]);
      console.log(`Admin created: ${ADMIN_EMAIL}`);
    }
  }
  await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
