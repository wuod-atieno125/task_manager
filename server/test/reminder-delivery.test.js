const test = require('node:test');
const assert = require('node:assert/strict');

const trace = [];
let inTransaction = false;
let failProvider = false;

const pool = {
  async connect() {
    return {
      async query(query) {
        trace.push(query);
        if (query === 'BEGIN') inTransaction = true;
        if (query === 'COMMIT' || query === 'ROLLBACK') inTransaction = false;
        if (query.includes('SELECT r.*,t.title')) {
          return {
            rows: [{
              id: 12,
              task_id: 21,
              user_id: 7,
              channel: 'email',
              title: 'Review report',
              email: 'user@example.test',
              task_status: 'pending',
              deleted_at: null,
              delivery_status: null,
              delivery_attempt_count: 0,
              delivery_started_at: null,
            }],
          };
        }
        if (query.includes('INSERT INTO notification_deliveries')) {
          return { rows: [{ attempt_count: 1 }] };
        }
        if (query.includes('INSERT INTO email_action_tokens')) return { rows: [{ id: 33 }] };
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

const emailServicePath = require.resolve('../src/services/emailService');
require.cache[emailServicePath] = {
  id: emailServicePath,
  filename: emailServicePath,
  loaded: true,
  exports: {
    async sendEmail(options) {
      assert.equal(inTransaction, false, 'provider requests must run outside database transactions');
      trace.push('provider:send');
      assert.match(options.messageId, /jipange360-reminder-12/);
      if (failProvider) throw Object.assign(new Error('provider unavailable'), { code: 'SMTP_UNAVAILABLE' });
      return { messageId: 'provider-message-1' };
    },
  },
};

const { handleReminderDelivery } = require('../worker');

test('email delivery is marked sent only after provider acceptance and outside transactions', async () => {
  trace.length = 0;
  failProvider = false;

  await handleReminderDelivery(12);

  const providerIndex = trace.indexOf('provider:send');
  const sentIndex = trace.findIndex((query) =>
    typeof query === 'string' && query.includes("SET status='sent',sent_at=now()")
  );
  assert.ok(providerIndex >= 0);
  assert.ok(sentIndex > providerIndex);
  assert.equal(inTransaction, false);
  assert.ok(trace.some((query) => typeof query === 'string' && query.includes("VALUES ($1,$2,$3,'processing',1,now())")));
});

test('provider failures record a bounded retry and invalidate the unsent action token', async () => {
  trace.length = 0;
  failProvider = true;

  await handleReminderDelivery(12);

  assert.ok(trace.some((query) => typeof query === 'string' && query.includes('UPDATE email_action_tokens SET used_at=now()')));
  assert.ok(trace.some((query) => typeof query === 'string' && query.includes("SET status='failed',last_error=$2")));
  assert.ok(trace.some((query) => typeof query === 'string' && query.includes('LEAST(30 * power(2, GREATEST($2 - 1, 0)), 3600)')));
  assert.equal(inTransaction, false);
});
