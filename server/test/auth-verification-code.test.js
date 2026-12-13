const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SESSION_SECRET = 'test-session-secret-with-more-than-32-chars';
process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_PORT = '587';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'test-user';
process.env.SMTP_PASSWORD = 'test-password';
process.env.SMTP_FROM = 'Jipange360 <verify@example.test>';

let insertedValues;
let verificationRow;
let incrementedAttempts = 0;
const pool = {
  async connect() {
    return {
      async query(query, values = []) {
        if (query.includes('SELECT id, pending_email FROM users')) {
          return { rows: [{ id: values[0], pending_email: null }] };
        }
        if (query.includes('INSERT INTO email_verification_tokens')) {
          insertedValues = values;
          return { rows: [] };
        }
        if (query.includes('SELECT t.id, t.user_id, t.token_hash')) {
          return { rows: verificationRow ? [verificationRow] : [] };
        }
        if (query.includes('SET attempt_count=attempt_count+1')) {
          incrementedAttempts += 1;
          return { rows: [] };
        }
        if (query.includes('UPDATE users SET email_verified = true')) {
          return { rows: [] };
        }
        return { rows: [] };
      },
      release() {},
    };
  },
};

const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: pool,
};

const userRepositoryPath = require.resolve('../src/repositories/userRepository');
require.cache[userRepositoryPath] = {
  id: userRepositoryPath,
  filename: userRepositoryPath,
  loaded: true,
  exports: {
    async findUserById(id) {
      return { id, email: 'code@example.com', email_verified: true };
    },
  },
};

const authServices = require('../src/services/authServices');

test('verification code is six digits, stored hashed, and verifies once', async () => {
  const userId = 18;
  const code = await authServices.createEmailVerificationCode(userId);
  assert.match(code, /^\d{6}$/);
  assert.notEqual(insertedValues[1], code);
  assert.equal(insertedValues[0], userId);
  assert.equal(insertedValues[2].length, 32);

  verificationRow = {
    id: 33,
    user_id: userId,
    token_hash: insertedValues[1],
    token_salt: insertedValues[2],
    attempt_count: 0,
  };
  const user = await authServices.verifyEmail('CODE@example.com', code);
  assert.equal(user.email_verified, true);
});

test('invalid verification codes increment the persisted attempt counter', async () => {
  const userId = 19;
  const code = await authServices.createEmailVerificationCode(userId);
  verificationRow = {
    id: 34,
    user_id: userId,
    token_hash: insertedValues[1],
    token_salt: insertedValues[2],
    attempt_count: 0,
  };
  const invalidCode = code === '000000' ? '000001' : '000000';

  await assert.rejects(authServices.verifyEmail('code@example.com', invalidCode), /invalid or expired/);
  assert.equal(incrementedAttempts, 1);
});
