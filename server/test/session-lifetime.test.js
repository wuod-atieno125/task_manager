const test = require('node:test');
const assert = require('node:assert/strict');

const sessionLifetime = require('../src/middleware/sessionLifetime');

test('active sessions get an absolute creation time if they predate the lifetime policy', () => {
  const req = { session: { userId: 7 } };
  let continued = false;

  sessionLifetime(req, {}, () => { continued = true; });

  assert.equal(continued, true);
  assert.ok(Number.isFinite(req.session.createdAt));
});

test('session lifetime does not expire an active session before the configured maximum', () => {
  const req = { session: { userId: 7, createdAt: Date.now() - 1000 } };
  let continued = false;

  sessionLifetime(req, {}, () => { continued = true; });

  assert.equal(continued, true);
});

test('session lifetime destroys an active session beyond its absolute maximum', async () => {
  const req = {
    session: {
      userId: 7,
      createdAt: Date.now() - 48 * 60 * 60 * 1000,
      destroy(callback) { callback(null); },
    },
  };
  const response = {
    statusCode: 200,
    clearedCookie: null,
    body: null,
    clearCookie(name) { this.clearedCookie = name; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };

  sessionLifetime(req, response, (error) => { throw error || new Error('Should not continue'); });

  assert.equal(response.statusCode, 401);
  assert.equal(response.clearedCookie, 'connect.sid');
  assert.match(response.body.message, /maximum lifetime/);
});
