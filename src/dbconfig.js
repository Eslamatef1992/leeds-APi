// Shared MySQL connection settings. DB_SOCKET (e.g. /var/run/mysqld/mysqld.sock) connects over the
// local unix socket, which also works with MySQL 8's default caching_sha2_password auth.
module.exports = () => ({
  ...(process.env.DB_SOCKET
    ? { socketPath: process.env.DB_SOCKET }
    : { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306) }),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
});
