const mysql = require('mysql2/promise');
const config = require('./dbconfig');

const pool = mysql.createPool({ ...config(), waitForConnections: true, connectionLimit: 10 });

module.exports = pool;
