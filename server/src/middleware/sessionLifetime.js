const configuredTimeout = Number(process.env.SESSION_ABSOLUTE_TIMEOUT_MS || 24 * 60 * 60 * 1000);
if (!Number.isSafeInteger(configuredTimeout) || configuredTimeout <= 0) {
  throw new Error('SESSION_ABSOLUTE_TIMEOUT_MS must be a positive integer.');
}

function sessionLifetime(req, res, next) {
  if (!req.session?.userId) return next();

  const createdAt = Number(req.session.createdAt);
  if (!Number.isFinite(createdAt)) {
    req.session.createdAt = Date.now();
    return next();
  }
  if (Date.now() - createdAt < configuredTimeout) return next();

  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie('connect.sid');
    return res.status(401).json({
      status: 'error',
      message: 'Your session has reached its maximum lifetime. Please sign in again.',
    });
  });
}

module.exports = sessionLifetime;
