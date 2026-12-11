require('dotenv').config();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function loadEnv() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  if (nodeEnv === 'production') {
    required('SESSION_SECRET');
    required('DB_NAME');
    required('DB_USER');
    required('DB_PASSWORD');
  } else {
    required('SESSION_SECRET');
  }
  if (process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  }
  return {
    nodeEnv,
    port: Number(process.env.PORT || 5000),
    clientOrigin: process.env.CLIENT_ORIGIN,
  };
}

module.exports = loadEnv();
