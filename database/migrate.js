require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

(async () => {
  const conn = await mysql.createConnection({ ...require('../src/dbconfig')(), multipleStatements: true });
  await conn.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
  console.log('Schema applied.');
  await conn.end();
})().catch((e) => { console.error(e); process.exit(1); });
