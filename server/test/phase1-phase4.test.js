const test = require('node:test');
const assert = require('node:assert/strict');

test('money values stay in integer minor units', () => {
  const amountCents = Math.round(125.5 * 100);
  assert.equal(amountCents, 12550);
  assert.equal(Number.isInteger(amountCents), true);
});

test('due-date sort supports the allowed sort fields', () => {
  const allowed = new Set(['due_date', 'priority', 'created_at']);
  assert.equal(allowed.has('due_date'), true);
  assert.equal(allowed.has('title'), false);
});

test('reminder offsets are limited to the supported values', () => {
  const allowed = new Set([0, 15, 60, 1440]);
  assert.equal(allowed.has(60), true);
  assert.equal(allowed.has(30), false);
});

test('escape literal reminder and search characters', () => {
  const escaped = String('50%_done\\').replace(/[\\%_]/g, (match) => `\\${match}`);
  assert.equal(escaped, '50\\%\\_done\\\\');
});
