const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');

process.env.SESSION_SECRET = 'test-session-secret-with-more-than-32-chars';
process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_PORT = '587';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'smtp-user';
process.env.SMTP_PASSWORD = 'smtp-password';
process.env.SMTP_FROM = 'Jipange360 <verify@example.test>';

let recoveryUser = { id: 41, email: 'reset@example.test' };
let insertedTokenValues;
let recoveryInsertQuery;
let tokenRow;
let sentEmail;
let updatedPasswordHash;
let attemptUpdateQuery;
let sessionInvalidationQuery;
let tokenConsumptionQuery;

const databasePath = require.resolve('../src/config/database');
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: {
    async connect() {
      return {
        async query(query, values = []) {
          if (query.includes('SELECT id, email FROM users')) {
            return { rows: recoveryUser ? [recoveryUser] : [] };
          }
          if (query.includes('SELECT id FROM users WHERE email=$1')) {
            return { rows: recoveryUser ? [{ id: recoveryUser.id }] : [] };
          }
          if (query.includes('INSERT INTO password_recovery_tokens')) {
            insertedTokenValues = values;
            recoveryInsertQuery = query;
            return { rows: [] };
          }
          if (query.includes('SELECT id, user_id, token_hash, token_salt, attempt_count')) {
            return { rows: tokenRow ? [tokenRow] : [] };
          }
          if (query.includes('SET attempt_count=attempt_count+1')) {
            attemptUpdateQuery = query;
            return { rows: [] };
          }
          if (query.includes('UPDATE password_recovery_tokens SET used_at=now() WHERE user_id=$1')) {
            tokenConsumptionQuery = query;
            return { rows: [] };
          }
          if (query.includes('UPDATE users SET password_hash=$2')) {
            updatedPasswordHash = values[1];
            return { rows: [] };
          }
          if (query.includes("DELETE FROM session WHERE sess->>'userId'=$1")) {
            sessionInvalidationQuery = { query, values };
            return { rows: [] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
    async query() {
      return { rows: [] };
    },
  },
};

const emailServicePath = require.resolve('../src/services/emailService');
require.cache[emailServicePath] = {
  id: emailServicePath,
  filename: emailServicePath,
  loaded: true,
  exports: {
    assertEmailConfigured() {},
    async sendEmail(message) {
      sentEmail = message;
    },
  },
};

const authServices = require('../src/services/authServices');

function createTokenRow(attemptCount = 0) {
  tokenRow = {
    id: 5,
    user_id: recoveryUser.id,
    token_hash: insertedTokenValues[1],
    token_salt: insertedTokenValues[2],
    attempt_count: attemptCount,
  };
}

test('password recovery emails a hashed six-digit code with a five-minute expiry', async () => {
  recoveryUser = { id: 41, email: 'reset@example.test' };
  sentEmail = undefined;

  await authServices.requestPasswordRecovery('RESET@example.test');

  const code = sentEmail.text.match(/\b\d{6}\b/)[0];
  assert.equal(insertedTokenValues[0], recoveryUser.id);
  assert.notEqual(insertedTokenValues[1], code);
  assert.match(code, /^\d{6}$/);
  assert.match(recoveryInsertQuery, /interval '5 minutes'/);
  assert.match(sentEmail.text, /expires in 5 minutes/);
  assert.match(sentEmail.html, /expires in 5 minutes/);
  assert.equal(sentEmail.to, recoveryUser.email);
});

test('unknown accounts receive no email from the recovery request service', async () => {
  recoveryUser = null;
  sentEmail = undefined;

  await authServices.requestPasswordRecovery('unknown@example.test');

  assert.equal(sentEmail, undefined);
});

test('a valid recovery code updates the password and invalidates existing sessions', async () => {
  recoveryUser = { id: 41, email: 'reset@example.test' };
  await authServices.requestPasswordRecovery(recoveryUser.email);
  const code = sentEmail.text.match(/\b\d{6}\b/)[0];
  createTokenRow();

  await authServices.resetPasswordWithCode({
    email: recoveryUser.email,
    code,
    newPassword: 'Newpassword456!',
  });

  assert.notEqual(updatedPasswordHash, 'Newpassword456!');
  assert.equal(await bcrypt.compare('Newpassword456!', updatedPasswordHash), true);
  assert.deepEqual(sessionInvalidationQuery.values, [String(recoveryUser.id)]);
  assert.match(sessionInvalidationQuery.query, /DELETE FROM session/);
  assert.match(tokenConsumptionQuery, /used_at=now\(\)/);
});

test('invalid recovery codes increment attempts without changing the password', async () => {
  recoveryUser = { id: 41, email: 'reset@example.test' };
  await authServices.requestPasswordRecovery(recoveryUser.email);
  createTokenRow();
  const invalidCode = sentEmail.text.match(/\b\d{6}\b/)[0] === '000000' ? '000001' : '000000';
  updatedPasswordHash = undefined;
  attemptUpdateQuery = undefined;

  await assert.rejects(
    authServices.resetPasswordWithCode({
      email: recoveryUser.email,
      code: invalidCode,
      newPassword: 'Newpassword456!',
    }),
    /recovery code is invalid or expired/
  );

  assert.match(attemptUpdateQuery, /attempt_count=attempt_count\+1/);
  assert.equal(updatedPasswordHash, undefined);
});

test('the fifth invalid recovery-code attempt consumes the code', async () => {
  recoveryUser = { id: 41, email: 'reset@example.test' };
  await authServices.requestPasswordRecovery(recoveryUser.email);
  createTokenRow(4);
  const issuedCode = sentEmail.text.match(/\b\d{6}\b/)[0];
  const invalidCode = issuedCode === '000000' ? '000001' : '000000';

  await assert.rejects(
    authServices.resetPasswordWithCode({
      email: recoveryUser.email,
      code: invalidCode,
      newPassword: 'Newpassword456!',
    }),
    /recovery code is invalid or expired/
  );

  assert.match(attemptUpdateQuery, /used_at=CASE WHEN attempt_count\+1 >= 5 THEN now\(\)/);
});
