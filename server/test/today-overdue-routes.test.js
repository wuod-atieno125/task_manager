const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-session-secret-with-more-than-32-chars';

const sessionModulePath = require.resolve('../src/config/session');
require.cache[sessionModulePath] = {
  exports(req, res, next) {
    req.session = { userId: 7 };
    next();
  },
  loaded: true,
};

const pool = require('../src/config/database');
const originalQuery = pool.query;
const overdueTask = {
  id: 21,
  title: 'Review project notes',
  status: 'pending',
  priority: 'HIGH',
  due_date: '2000-01-01',
  estimate_minutes: 30,
  deleted_at: null,
};

pool.query = async (query) => {
  if (query.includes('CREATE TABLE IF NOT EXISTS login_attempts')) {
    return { rows: [] };
  }
  if (query.includes('SELECT timezone FROM users')) {
    return { rows: [{ timezone: 'Africa/Nairobi' }] };
  }
  if (query.includes('SELECT * FROM tasks WHERE user_id=$1 AND status=\'pending\'')) {
    return { rows: [overdueTask] };
  }
  throw new Error(`Unexpected database query in test: ${query}`);
};

const app = require('../app');
const server = app.listen(0);

test('today and overdue endpoints reach phase-two handlers and return task data', async (t) => {
  if (!server.listening) {
    await new Promise((resolve) => server.once('listening', resolve));
  }
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    pool.query = originalQuery;
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const todayResponse = await fetch(`${baseUrl}/today?availableMinutes=240`);
  assert.equal(todayResponse.status, 200);
  const todayBody = await todayResponse.json();
  assert.equal(todayBody.data.items[0].task.id, overdueTask.id);
  assert.ok(todayBody.data.items[0].reasons.includes('High priority'));

  const overdueResponse = await fetch(`${baseUrl}/tasks/overdue`);
  assert.equal(overdueResponse.status, 200);
  const overdueBody = await overdueResponse.json();
  assert.equal(overdueBody.data.older[0].id, overdueTask.id);
});
