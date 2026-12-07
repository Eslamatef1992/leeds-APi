require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection({ ...require('../src/dbconfig')(), multipleStatements: true });
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  // Columns added after the first release (works on MySQL 8 and MariaDB)
  const ADD = [
    ['products', 'description_ar', 'TEXT NULL AFTER description'],
    ['downloads', 'title_ar', 'VARCHAR(190) NULL AFTER title'],
    ['products', 'color_family', 'VARCHAR(40) NULL AFTER color'],
    ['products', 'pack_unit', 'VARCHAR(20) NULL'],
    ['products', 'box_pieces', 'INT NULL'],
    ['products', 'box_m2', 'DECIMAL(10,3) NULL'],
    ['products', 'box_weight', 'DECIMAL(10,2) NULL'],
    ['products', 'pallet_boxes', 'INT NULL'],
    ['products', 'pallet_weight', 'DECIMAL(10,2) NULL'],
    ['admins', 'role', "VARCHAR(20) NOT NULL DEFAULT 'editor' AFTER password_hash"],
  ];
  for (const [table, col, def] of ADD) {
    const [rows] = await conn.query(
      'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, col]);
    if (!rows.length) {
      await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`); console.log(`Added ${table}.${col}`);
      // admins that existed before roles were introduced become super admins
      if (col === 'role') await conn.query("UPDATE admins SET role = 'super'");
    }
  }
  // Fill missing colour families from the default map
  const { familyOf } = require('../src/colors');
  const [noFam] = await conn.query('SELECT id, color FROM products WHERE color_family IS NULL AND color IS NOT NULL');
  for (const r of noFam) await conn.query('UPDATE products SET color_family = ? WHERE id = ?', [familyOf(r.color), r.id]);
  // About page defaults (only when not set yet)
  for (const [k, v] of Object.entries(require('../src/aboutDefaults'))) {
    await conn.query('INSERT IGNORE INTO settings (`key`, `value`) VALUES (?, ?)', [k, v]);
  }
  // Build the embeddable map from a Google Maps link saved before links were converted
  const [[mapIn]] = await conn.query("SELECT `value` FROM settings WHERE `key` = 'map_embed_url'");
  const [[mapOut]] = await conn.query("SELECT `value` FROM settings WHERE `key` = 'map_embed'");
  if (mapIn && mapIn.value && !mapOut) {
    const m = await require('../src/maps').normalizeMap(mapIn.value);
    for (const [k, v] of Object.entries(m)) await conn.query('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [k, v]);
    console.log('Google Maps link converted for the website.');
  }
  const added = await require('../src/attributes').seedFromProducts(conn);
  if (added) console.log(`Added ${added} dropdown values from existing products.`);
  console.log('Schema applied.');
  await conn.end();
})().catch((e) => { console.error(e); process.exit(1); });
