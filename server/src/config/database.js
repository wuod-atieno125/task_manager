require('dotenv').config();

const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,

  ssl: process.env.DB_SSL_CA
    ? {
        rejectUnauthorized: true,
        ca: process.env.DB_SSL_CA,
      }
    : process.env.NODE_ENV === 'production'
      ? { rejectUnauthorized: true }
      : false,
});

pool.on('error', (error) => {
  console.error('Unexpected PostgreSQL error', error.message);
});

module.exports = pool;