require('dotenv').config();

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change-me') {
  console.error('JWT_SECRET must be set to a long random value in .env');
  process.exit(1);
}

const app = require('./app');
const port = Number(process.env.PORT || 4710);
// Bind to localhost only: nginx is the public entry point
app.listen(port, '127.0.0.1', () => console.log(`Leeds API listening on 127.0.0.1:${port}`));
