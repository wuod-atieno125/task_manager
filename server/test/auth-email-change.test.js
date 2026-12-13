const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SESSION_SECRET = 'test-session-secret-with-more-than-32-chars';
process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_PORT = '587';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'test-user';
process.env.SMTP_PASSWORD = 'test-password';
process.env.SMTP_FROM = 'Jipange360 <verify@example.test>';

const sentEmails = [];
const tokenInsertValues = [];
let lastProfileValues;
let verificationRow;
const existingUser = {
  id: 8,
  email: 'old@example.com',
  pending_email: null,
  password_hash: 'test-hash',
  profile_picture: null,
  email_verified: true,
};
const updatedProfile = {
  id: existingUser.id,
  name: 'Test User',
  email: existingUser.email,
  pending_email: null,
  email_verified: true,
};

const bcryptPath = require.resolve('bcrypt');
require.cache[bcryptPath] = {
  id: bcryptPath,
  filename: bcryptPath,
  loaded: true,
  exports: { async compare() { return true; } },
};

const pool = {
  async connect() {
    return {
      async query(query, values = []) {
        if (query.includes('SELECT id, pending_email FROM users')) {
          return { rows: [{ id: existingUser.id, pending_email: existingUser.pending_email }] };
        }
        if (query.includes('INSERT INTO email_verification_tokens')) {
          tokenInsertValues.push(values);
        }
        if (query.includes('SELECT t.id, t.user_id, t.token_hash')) {
          return { rows: verificationRow ? [verificationRow] : [] };
        }
        if (query.includes('UPDATE users') && query.includes('SET email = COALESCE(pending_email, email)')) {
          existingUser.email = existingUser.pending_email || existingUser.email;
          existingUser.pending_email = null;
          existingUser.email_verified = true;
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
    async findUserCredentialsById() { return existingUser; },
    async findUserById() { return { ...existingUser }; },
    async findUserByEmailForOtherId() { return null; },
    async updateUserProfile(id, values) {
      lastProfileValues = values;
      updatedProfile.pending_email = values.email === existingUser.email ? null : values.email;
      existingUser.pending_email = updatedProfile.pending_email;
      return { ...updatedProfile, id };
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
      sentEmails.push(message);
      return { messageId: `test-${sentEmails.length}` };
    },
  },
};

const authServices = require('../src/services/authServices');

test('email changes preserve the verified address and send a hashed-code flow to both addresses', async () => {
  const updatedUser = await authServices.updateProfile(existingUser.id, {
    name: 'Test User',
    email: ' NEW@example.com ',
    currentPassword: 'current-password',
  });

  assert.equal(updatedUser.email, 'old@example.com');
  assert.equal(updatedUser.pending_email, 'new@example.com');
  assert.equal(updatedUser.email_verified, true);
  assert.equal(sentEmails.length, 2);
  assert.equal(sentEmails[0].to, 'new@example.com');
  assert.equal(sentEmails[1].to, 'old@example.com');
  assert.match(sentEmails[0].text, /\d{6}/);

  const submittedCode = sentEmails[0].text.match(/\d{6}/)[0];
  assert.equal(tokenInsertValues.length, 1);
  assert.equal(tokenInsertValues[0][0], existingUser.id);
  assert.notEqual(tokenInsertValues[0][1], submittedCode);
});

test('saving an unchanged pending email does not invalidate or resend its verification code', async () => {
  existingUser.pending_email = 'new@example.com';
  const initialEmailCount = sentEmails.length;
  const updatedUser = await authServices.updateProfile(existingUser.id, {
    name: 'Test User',
    email: 'new@example.com',
  });

  assert.equal(updatedUser.pending_email, 'new@example.com');
  assert.equal(sentEmails.length, initialEmailCount);
  assert.equal(tokenInsertValues.length, 1);
});

test('a valid code activates the pending email and consumes its verification token', async () => {
  existingUser.pending_email = 'new@example.com';
  existingUser.email_verified = true;
  const code = sentEmails[0].text.match(/\d{6}/)[0];
  verificationRow = {
    id: 21,
    user_id: existingUser.id,
    token_hash: tokenInsertValues[0][1],
    token_salt: tokenInsertValues[0][2],
    attempt_count: 0,
  };

  const verifiedUser = await authServices.verifyEmail('NEW@example.com', code);

  assert.equal(verifiedUser.email, 'new@example.com');
  assert.equal(verifiedUser.pending_email, null);
  assert.equal(verifiedUser.email_verified, true);
});

test('profile pictures are decoded and normalized to JPEG before persistence', async () => {
  const sharp = require('sharp');
  existingUser.pending_email = null;
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: '#3a8' },
  }).png().toBuffer();

  await authServices.updateProfile(existingUser.id, {
    name: 'Test User',
    email: existingUser.email,
    profilePicture: `data:image/png;base64,${png.toString('base64')}`,
  });

  assert.match(lastProfileValues.profilePicture, /^data:image\/jpeg;base64,/);
  const normalized = Buffer.from(lastProfileValues.profilePicture.split(',')[1], 'base64');
  assert.equal((await sharp(normalized).metadata()).format, 'jpeg');
});

test('profile picture signatures without a decodable image are rejected', async () => {
  await assert.rejects(
    authServices.updateProfile(existingUser.id, {
      name: 'Test User',
      email: existingUser.email,
      profilePicture: 'data:image/png;base64,iVBORw0KGgo=',
    }),
    { statusCode: 400, message: /valid supported image/ }
  );
});
