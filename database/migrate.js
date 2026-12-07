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
  ];
  for (const [table, col, def] of ADD) {
    const [rows] = await conn.query(
      'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, col]);
    if (!rows.length) { await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${def}`); console.log(`Added ${table}.${col}`); }
  }
  console.log('Schema applied.');
  await conn.end();
})().catch((e) => { console.error(e); process.exit(1); });
