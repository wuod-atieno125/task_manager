const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_PORT = '587';
process.env.SMTP_SECURE = 'false';
process.env.SMTP_USER = 'test-user';
process.env.SMTP_PASSWORD = 'test-password';
process.env.SMTP_FROM = 'Jipange360 <verify@example.test>';

const databasePath = require.resolve('../src/config/database');
const insertedValues = [];
let queryCount = 0;

const pool = {
  async query(query, values = []) {
    queryCount += 1;
    if (query.includes('WHERE email = $1')) {
      return { rows: [] };
    }
    if (query.includes('INSERT INTO users')) {
      insertedValues.push({ query, values });
      return {
        rows: [{
          id: 17,
          name: values[0],
          email: values[1],
          timezone: values[3],
        }],
      };
    }
    throw new Error(`Unexpected database query in test: ${query}`);
  },
};

require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: pool,
};

const authServices = require('../src/services/authServices');

test('registration hashes a valid password and persists the selected timezone', async () => {
  const user = await authServices.registerUser({
    name: '  Hani Masinde  ',
    email: '  HANI@example.com ',
    password: 'Longpassword123!',
    timezone: 'Africa/Nairobi',
    termsAccepted: true,
  });

  assert.equal(user.name, 'Hani Masinde');
  assert.equal(user.email, 'hani@example.com');
  assert.equal(user.timezone, 'Africa/Nairobi');
  assert.match(insertedValues[0].query, /password_hash, timezone/);
  assert.equal(insertedValues[0].values[3], 'Africa/Nairobi');
  assert.notEqual(insertedValues[0].values[2], 'Longpassword123!');
});

test('registration accepts UTC as a timezone', async () => {
  const user = await authServices.registerUser({
    name: 'Hani Masinde',
    email: 'utc@example.com',
    password: 'Longpassword123!',
    timezone: 'UTC',
    termsAccepted: true,
  });

  assert.equal(user.timezone, 'UTC');
});

test('registration accepts an 8-character password with the required character types', async () => {
  const user = await authServices.registerUser({
    name: 'Hani Masinde',
    email: 'eight@example.com',
    password: 'Aa1!bcde',
    timezone: 'UTC',
    termsAccepted: true,
  });

  assert.equal(user.email, 'eight@example.com');
});

test('registration rejects weak passwords, invalid timezones, and missing consent before database writes', async () => {
  const initialQueryCount = queryCount;
  const validFields = {
    name: 'Hani Masinde',
    email: 'hani@example.com',
    password: 'Longpassword123!',
    timezone: 'Africa/Nairobi',
    termsAccepted: true,
  };

  await assert.rejects(
    authServices.registerUser({ ...validFields, password: 'Aa1!abc' }),
    { statusCode: 400, message: /8-72 characters/ }
  );
  await assert.rejects(
    authServices.registerUser({ ...validFields, password: `Aa1!${'🔥'.repeat(18)}` }),
    { statusCode: 400, message: /72 bytes/ }
  );
  await assert.rejects(
    authServices.registerUser({ ...validFields, timezone: 'Mars/Olympus' }),
    { statusCode: 400, message: 'Timezone is invalid.' }
  );
  await assert.rejects(
    authServices.registerUser({ ...validFields, termsAccepted: false }),
    { statusCode: 400, message: /must agree/ }
  );

  assert.equal(queryCount, initialQueryCount);
});

test('registration fails before database writes when real email delivery is not configured', async () => {
  const savedConfig = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURE: process.env.SMTP_SECURE,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASSWORD: process.env.SMTP_PASSWORD,
    SMTP_FROM: process.env.SMTP_FROM,
    EMAIL_FROM: process.env.EMAIL_FROM,
  };
  const initialQueryCount = queryCount;
  for (const name of Object.keys(savedConfig)) delete process.env[name];

  await assert.rejects(
    authServices.registerUser({
      name: 'Hani Masinde',
      email: 'unconfigured@example.com',
      password: 'Longpassword123!',
      timezone: 'UTC',
      termsAccepted: true,
    }),
    (error) => error.statusCode === 503 && /SMTP_HOST.*SMTP_PORT.*SMTP_FROM/.test(error.message)
  );
  assert.equal(queryCount, initialQueryCount);
  Object.assign(process.env, savedConfig);
});
