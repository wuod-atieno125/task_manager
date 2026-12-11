const test = require('node:test');
const assert = require('node:assert/strict');
const trustedOrigins = require('../src/config/trustedOrigins');

test('allows the Vite fallback origin used by the local client', () => {
  assert.equal(trustedOrigins.has('http://localhost:5174'), true);
});

test('does not trust arbitrary origins', () => {
  assert.equal(trustedOrigins.has('https://untrusted.example'), false);
});
