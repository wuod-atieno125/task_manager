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
    req.session = {};
    next();
  },
};

const pool = require('../src/config/database');
const originalQuery = pool.query;
const originalConnect = pool.connect;
const token = { id: 9, user_id: 7, reminder_id: 5, action: 'complete' };
const state = { used: false, taskUpdates: 0, failTaskUpdate: false };

pool.query = async (query) => {
  if (query.includes('CREATE TABLE IF NOT EXISTS login_attempts')) return { rows: [] };
  if (query.includes('FROM email_action_tokens')) {
    return { rows: state.used ? [] : [token] };
  }
  throw new Error(`Unexpected pool query in email action test: ${query}`);
};

pool.connect = async () => {
  let tokenBeforeTransaction;
  let updatesBeforeTransaction;
  let claimedInTransaction = false;
  let updatedTaskInTransaction = false;
  return {
    async query(query) {
      if (query === 'BEGIN') {
        tokenBeforeTransaction = state.used;
        updatesBeforeTransaction = state.taskUpdates;
        return { rows: [] };
      }
      if (query === 'COMMIT') return { rows: [] };
      if (query === 'ROLLBACK') {
        if (claimedInTransaction) state.used = tokenBeforeTransaction;
        if (updatedTaskInTransaction) state.taskUpdates = updatesBeforeTransaction;
        return { rows: [] };
      }
      if (query.includes('UPDATE email_action_tokens') && query.includes('RETURNING id,user_id,reminder_id,action')) {
        if (state.used) return { rows: [] };
        state.used = true;
        claimedInTransaction = true;
        return { rows: [token] };
      }
      if (query.includes('SELECT r.task_id')) {
        assert.match(query, /t\.user_id=r\.user_id/);
        return { rows: [{ task_id: 21 }] };
      }
      if (query.includes("UPDATE tasks SET status='completed'")) {
        if (state.failTaskUpdate) throw new Error('test task update failure');
        state.taskUpdates += 1;
        updatedTaskInTransaction = true;
        return { rows: [{ id: 21 }] };
      }
      throw new Error(`Unexpected client query in email action test: ${query}`);
    },
    release() {},
  };
};

const app = require('../app');
const server = app.listen(0);

async function postAction() {
  return fetch(`http://127.0.0.1:${server.address().port}/a/raw-token`, {
    method: 'POST',
    redirect: 'manual',
  });
}

test('GET previews do not consume tokens and concurrent POSTs apply an action once', async () => {
  if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));

  const preview = await fetch(`http://127.0.0.1:${server.address().port}/a/raw-token`);
  assert.equal(preview.status, 200);
  assert.equal(state.used, false);
  assert.equal(state.taskUpdates, 0);

  const responses = await Promise.all([postAction(), postAction()]);
  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [302, 404],
    JSON.stringify({ state, bodies: await Promise.all(responses.map((response) => response.text())) })
  );
  assert.equal(state.used, true);
  assert.equal(state.taskUpdates, 1);
});

test('a failed task action rolls back token consumption so it can be retried', async () => {
  state.used = false;
  state.taskUpdates = 0;
  state.failTaskUpdate = true;

  const failedResponse = await postAction();
  assert.equal(failedResponse.status, 500);
  assert.equal(state.used, false);
  assert.equal(state.taskUpdates, 0);

  state.failTaskUpdate = false;
  const retryResponse = await postAction();
  assert.equal(retryResponse.status, 302);
  assert.equal(state.used, true);
  assert.equal(state.taskUpdates, 1);
});

after(async () => {
  if (server.listening) {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
  pool.query = originalQuery;
  pool.connect = originalConnect;
});
