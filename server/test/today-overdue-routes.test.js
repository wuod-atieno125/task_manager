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
let movedDueDate;
const overdueTask = {
  id: 21,
  title: 'Review project notes',
  status: 'pending',
  priority: 'HIGH',
  due_date: '2000-01-01',
  estimate_minutes: 30,
  deleted_at: null,
};

pool.query = async (query, values = []) => {
  if (query.includes('CREATE TABLE IF NOT EXISTS login_attempts')) {
    return { rows: [] };
  }
  if (query.includes('SELECT timezone FROM users')) {
    return { rows: [{ timezone: 'Africa/Nairobi' }] };
  }
  if (query.includes('SELECT * FROM tasks WHERE user_id=$1 AND status=\'pending\'')) {
    return { rows: [overdueTask] };
  }
  if (query.includes('UPDATE tasks SET due_date=$3::date')) {
    movedDueDate = values[2];
    return { rows: [{ id: overdueTask.id, title: overdueTask.title, due_date: movedDueDate }] };
  }
  if (query.includes('INSERT INTO task_activity')) {
    return { rows: [] };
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

  const moveResponse = await fetch(`${baseUrl}/tasks/overdue/move-to-tomorrow`, {
    method: 'POST',
    headers: { origin: 'http://localhost:5173', 'content-type': 'application/json' },
    body: JSON.stringify({ taskIds: [overdueTask.id] }),
  });
  assert.equal(moveResponse.status, 200);
  const moveBody = await moveResponse.json();
  const todayKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const expectedTomorrow = new Date(`${todayKey}T00:00:00Z`)
  expectedTomorrow.setUTCDate(expectedTomorrow.getUTCDate() + 1)
  const tomorrowKey = expectedTomorrow.toISOString().slice(0, 10)
  assert.equal(movedDueDate, tomorrowKey)
  assert.equal(moveBody.data[0].due_date, tomorrowKey)
});
