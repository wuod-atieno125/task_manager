
function errorMiddleware(err, req, res, next) {
  const statusCode = err.statusCode || 500;
  const code = err.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR');
  const requestId = req.id;

  if (statusCode >= 500) {
    console.error(err);
  }

  return res.status(statusCode).json({
    error: {
      code,
      message: statusCode >= 500 ? 'Internal server error' : err.message,
      requestId,
    },
  });
}

module.exports = errorMiddleware;