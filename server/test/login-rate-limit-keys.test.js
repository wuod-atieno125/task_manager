const test = require('node:test');
const assert = require('node:assert/strict');

const { getLoginRateLimitKeys } = require('../src/middleware/loginRateLimiter');

test('login limits use separate normalized-account, IP, and IP/account keys without storing email text', () => {
  const first = getLoginRateLimitKeys({
    ip: '192.0.2.1',
    body: { email: ' Person@Example.com ' },
  });
  const sameAccountOtherIp = getLoginRateLimitKeys({
    ip: '198.51.100.8',
    body: { email: 'person@example.com' },
  });
  const sameIpOtherAccount = getLoginRateLimitKeys({
    ip: '192.0.2.1',
    body: { email: 'other@example.com' },
  });

  assert.equal(first.account, sameAccountOtherIp.account);
  assert.notEqual(first.pair, sameAccountOtherIp.pair);
  assert.notEqual(first.ip, sameAccountOtherIp.ip);
  assert.notEqual(first.account, sameIpOtherAccount.account);
  assert.equal(first.ip, sameIpOtherAccount.ip);
  assert.notEqual(first.pair, sameIpOtherAccount.pair);
  assert.equal(first.account.length, 64);
  assert.equal(first.account.includes('person'), false);
});
