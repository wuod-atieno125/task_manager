const trustedOrigins = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  process.env.CLIENT_ORIGIN,
].filter(Boolean));

module.exports = trustedOrigins;
