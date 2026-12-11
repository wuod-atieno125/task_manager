const test = require('node:test');
const assert = require('node:assert/strict');

const pool = require('../src/config/database');
const reminderService = require('../src/services/reminderService');

test('snooze uses the reminder status without a task status collision', async () => {
  const originalConnect = pool.connect;
  pool.connect = async () => ({
    async query(query) {
      if (query.includes('SELECT r.*')) {
        return {
          rows: [{
            id: 12,
            task_id: 3,
            user_id: 7,
            status: query.includes('t.status') ? 'pending' : 'scheduled',
          }],
        };
      }

      if (query.includes('INSERT INTO reminders')) {
        return { rows: [{ id: 13, task_id: 3, user_id: 7, status: 'scheduled' }] };
      }

      return { rows: [] };
    },
    release() {},
  });

  try {
    const snoozed = await reminderService.snooze(7, 12, 15);
    assert.equal(snoozed.id, 13);
  } finally {
    pool.connect = originalConnect;
  }
});
