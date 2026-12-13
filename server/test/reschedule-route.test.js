const { after, test } = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-with-more-than-32-chars';

const sessionModulePath = require.resolve('../src/config/session');
require.cache[sessionModulePath] = {
  id: sessionModulePath,
  filename: sessionModulePath,
  loaded: true,
  exports(req, res, next) {
    req.session = { userId: 7 };
    next();
  },
};

const reminderServicePath = require.resolve('../src/services/reminderService');
require.cache[reminderServicePath] = {
  id: reminderServicePath,
  filename: reminderServicePath,
  loaded: true,
  exports: { async regenerateForTask() { return []; } },
};

const pool = require('../src/config/database');
const originalQuery = pool.query;
const task = {
  id: 42,
  user_id: 7,
  status: 'pending',
  due_date: '2026-12-20',
  deleted_at: null,
};
let activityValues;
pool.query = async (query, values = []) => {
  if (query.includes('CREATE TABLE IF NOT EXISTS login_attempts')) return { rows: [] };
  if (query.includes('UPDATE tasks SET due_date=$3::date')) return { rows: [task] };
  if (query.includes("VALUES ($1,$2,'reschedule'")) {
    assert.match(query, /jsonb_build_object\('due_date',\$3::date\)/);
    activityValues = values;
    return { rows: [] };
  }
  throw new Error(`Unexpected database query in reschedule route test: ${query}`);
};

const app = require('../app');
const server = app.listen(0);

test('rescheduling records the due date using an explicit PostgreSQL date cast', async () => {
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/tasks/42/reschedule`, {
    method: 'POST',
    headers: {
      origin: 'http://localhost:5173',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ dueDate: '2026-12-20' }),
  });

  assert.equal(response.status, 200);
  assert.equal(activityValues[0], 42);
  assert.equal(activityValues[1], 7);
  assert.equal(activityValues[2], '2026-12-20');
});

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  pool.query = originalQuery;
});
