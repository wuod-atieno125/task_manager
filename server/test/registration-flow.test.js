const test = require('node:test');
const assert = require('node:assert/strict');

const authServicesPath = require.resolve('../src/services/authServices');
let emailSent = 0;
const sentCodes = [];
require.cache[authServicesPath] = {
  id: authServicesPath,
  filename: authServicesPath,
  loaded: true,
  exports: {
    async registerUser() {
      return { id: 12, email: 'new@example.com' };
    },
    async createEmailVerificationCode() {
      return '045672';
    },
    async sendVerificationEmail(user, code) {
      emailSent += 1;
      sentCodes.push({ email: user.email, code });
    },
    async deleteUnverifiedUser() {},
  },
};

const authController = require('../src/controllers/authController');

function registerRequest() {
  return new Promise((resolve, reject) => {
    const response = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ statusCode: this.statusCode, body });
      },
    };
    authController.register({ body: {} }, response, reject);
  });
}

test('registration sends a six-digit verification code and never returns it to the client', async () => {
  process.env.NODE_ENV = 'development';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'test-user';
  process.env.SMTP_PASSWORD = 'test-password';
  process.env.SMTP_FROM = 'Jipange360 <verify@example.test>';

  const { statusCode, body } = await registerRequest();
  assert.equal(statusCode, 201);
  assert.equal(body.data.email, 'new@example.com');
  assert.equal(body.data.verificationUrl, undefined);
  assert.equal(body.data.code, undefined);
  assert.equal(emailSent, 1);
  assert.deepEqual(sentCodes[0], { email: 'new@example.com', code: '045672' });
});

test('production registration also sends the code through the configured email provider', async () => {
  process.env.NODE_ENV = 'production';
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '587';
  process.env.SMTP_SECURE = 'false';
  process.env.SMTP_USER = 'test-user';
  process.env.SMTP_PASSWORD = 'test-password';
  process.env.SMTP_FROM = 'Jipange360 <verify@example.com>';
  process.env.CLIENT_ORIGIN = 'https://jipange.example.com';

  const { statusCode, body } = await registerRequest();
  assert.equal(statusCode, 201);
  assert.equal(body.data.verificationUrl, undefined);
  assert.equal(body.data.code, undefined);
  assert.equal(emailSent, 2);
});
