const test = require('node:test');
const assert = require('node:assert/strict');

const nodemailerPath = require.resolve('nodemailer');
let transportOptions;
let sentMessage;
let sendError;
require.cache[nodemailerPath] = {
  id: nodemailerPath,
  filename: nodemailerPath,
  loaded: true,
  exports: {
    createTransport(options) {
      transportOptions = options;
      return {
        async sendMail(message) {
          sentMessage = message;
          if (sendError) throw sendError;
          return { messageId: '<message@example.test>' };
        },
      };
    },
  },
};

const emailService = require('../src/services/emailService');

function configureSmtp() {
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_USER: 'smtp-user',
    SMTP_PASSWORD: 'smtp-password',
    SMTP_FROM: 'Jipange360 <verify@example.test>',
  });
}

test('SMTP delivery requires complete configuration and a valid port', async () => {
  configureSmtp();
  delete process.env.SMTP_PASSWORD;
  assert.throws(emailService.assertEmailConfigured, {
    statusCode: 503,
    message: /SMTP_PASSWORD/,
  });

  configureSmtp();
  process.env.SMTP_PORT = '70000';
  assert.throws(emailService.assertEmailConfigured, {
    statusCode: 503,
    message: /SMTP_PORT must be an integer/,
  });
});

test('SMTP delivery uses authenticated STARTTLS and the configured sender', async () => {
  configureSmtp();
  const result = await emailService.sendEmail({
    to: 'user@example.test',
    subject: 'Test',
    text: 'Message',
  });

  assert.equal(transportOptions.host, 'smtp.example.test');
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.equal(transportOptions.requireTLS, true);
  assert.deepEqual(transportOptions.auth, { user: 'smtp-user', pass: 'smtp-password' });
  assert.equal(sentMessage.from, 'Jipange360 <verify@example.test>');
  assert.equal(sentMessage.to, 'user@example.test');
  assert.deepEqual(result, { messageId: '<message@example.test>' });
});

test('SMTP delivery failures surface a sanitized error', async () => {
  configureSmtp();
  sendError = Object.assign(new Error('Sensitive provider response'), { code: 'EAUTH' });
  await assert.rejects(
    emailService.sendEmail({ to: 'user@example.test', subject: 'Test', text: 'Message' }),
    { code: 'EAUTH', message: 'SMTP email delivery failed.' }
  );
  sendError = undefined;
});

test('SMTP_FROM takes precedence over the legacy EMAIL_FROM setting', async () => {
  configureSmtp();
  process.env.SMTP_FROM = 'Jipange360 <new@example.test>';
  process.env.EMAIL_FROM = 'Jipange360 <legacy@example.test>';

  await emailService.sendEmail({
    to: 'user@example.test',
    subject: 'Test',
    text: 'Message',
  });

  assert.equal(sentMessage.from, 'Jipange360 <new@example.test>');
});
