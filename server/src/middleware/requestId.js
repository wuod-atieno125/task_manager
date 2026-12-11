const crypto = require('node:crypto');

function requestId(req, res, next) {
  const incomingId = req.get('X-Request-Id');
  const id = typeof incomingId === 'string' && incomingId.length <= 128
    ? incomingId
    : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

module.exports = requestId;
