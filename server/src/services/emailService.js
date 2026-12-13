const nodemailer = require('nodemailer');

let transport;
let transportConfigKey;

function getEmailConfig() {
  const required = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD'];
  const missing = required.filter((name) => !process.env[name]);
  const from = process.env.SMTP_FROM || process.env.EMAIL_FROM;
  if (!from) missing.push('SMTP_FROM');
  if (missing.length) {
    const error = new Error(`SMTP email is not configured. Set ${missing.join(', ')}.`);
    error.statusCode = 503;
    throw error;
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    const error = new Error('SMTP_PORT must be an integer between 1 and 65535.');
    error.statusCode = 503;
    throw error;
  }

  const secureValue = process.env.SMTP_SECURE.toLowerCase();
  if (secureValue !== 'true' && secureValue !== 'false') {
    const error = new Error('SMTP_SECURE must be either true or false.');
    error.statusCode = 503;
    throw error;
  }

  return {
    host: process.env.SMTP_HOST,
    port,
    secure: secureValue === 'true',
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD,
    from,
  };
}

function getTransport(config) {
  const configKey = JSON.stringify(config);
  if (!transport || transportConfigKey !== configKey) {
    transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: !config.secure,
      auth: { user: config.user, pass: config.password },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
    transportConfigKey = configKey;
  }
  return transport;
}

function assertEmailConfigured() {
  getEmailConfig();
}

async function sendEmail({ to, subject, text, html, headers, messageId }) {
  const config = getEmailConfig();
  try {
    const result = await getTransport(config).sendMail({
      from: config.from,
      to,
      subject,
      text,
      html,
      headers,
      messageId,
    });
    return { messageId: result.messageId };
  } catch (error) {
    const deliveryError = new Error('SMTP email delivery failed.');
    deliveryError.code = typeof error.code === 'string' ? error.code : 'SMTP_DELIVERY_FAILED';
    throw deliveryError;
  }
}

module.exports = { assertEmailConfigured, sendEmail };
