
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
require('./src/config/env');

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const trustedOrigins = require('./src/config/trustedOrigins');
const sessionMiddleware = require('./src/config/session');
const sessionLifetime = require('./src/middleware/sessionLifetime');
const taskRoutes = require('./src/routes/taskRoutes');
const authMiddleware = require('./src/middleware/authMiddleware');
const errorMiddleware = require('./src/middleware/errorMiddleware');
const authRoutes = require('./src/routes/authRoutes');
const dashboardRoutes = require('./src/routes/dashboardRoutes');
const requestId = require('./src/middleware/requestId');
const habitRoutes = require('./src/routes/habitRoutes');
const focusRoutes = require('./src/routes/focusRoutes');
const phase2Routes = require('./src/routes/phase2Routes');
const crypto = require('node:crypto');
const pool = require('./src/config/database');

const app = express();
app.use(requestId);

if (process.env.NODE_ENV === 'production') {
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 1);
  app.set('trust proxy', Number.isInteger(trustProxyHops) && trustProxyHops >= 0
    ? trustProxyHops
    : 1);
}
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || trustedOrigins.has(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Request origin is not allowed.'));
  },
  credentials: true,
}));

app.use(helmet());
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Parse incoming request bodies
app.use(express.json({ limit: '2mb' }));

// Initialize server-side sessions
app.use(sessionMiddleware);
app.use(sessionLifetime);

// API health check
app.get('/api/health', (req, res) => {
  pool.query("SELECT heartbeat_at FROM worker_heartbeats WHERE name='reminder-worker'")
    .then(({ rows }) => {
      const heartbeat = rows[0]?.heartbeat_at;
      const workerAlive = heartbeat
        ? Date.now() - new Date(heartbeat).getTime() < 2 * 60 * 1000
        : false;
      res.status(workerAlive ? 200 : 503).json({
        status: workerAlive ? 'success' : 'degraded',
        message: 'Jipange360 API is running',
        workerAlive,
      });
    })
    .catch(() => res.status(503).json({ status:'degraded', message:'API health check could not query worker status.', workerAlive:false }));
});

async function getActionToken(req) {
  const hash = crypto.createHash('sha256').update(req.params.token).digest('hex');
  const { rows } = await pool.query(`
    SELECT * FROM email_action_tokens
    WHERE token_hash=$1 AND expires_at>now() AND used_at IS NULL
  `, [hash]);
  return rows[0] || null;
}

app.get('/a/:token', async (req, res) => {
  const token = await getActionToken(req);
  if (!token) return res.status(404).send('This action link is invalid or expired.');
  res.type('html').send(`<!doctype html><title>Jipange360 action</title><h1>Confirm reminder action</h1><p>${token.action}</p><form method="POST"><button type="submit">Confirm</button></form>`);
});

app.post('/a/:token', async (req, res) => {
  const hash = crypto.createHash('sha256').update(req.params.token).digest('hex');
  const client = await pool.connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    const { rows: tokenRows } = await client.query(`
      UPDATE email_action_tokens
      SET used_at=now()
      WHERE token_hash=$1 AND expires_at>now() AND used_at IS NULL
      RETURNING id,user_id,reminder_id,action
    `, [hash]);
    const token = tokenRows[0];
    if (!token) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return res.status(404).json({
        error: { code: 'INVALID_TOKEN', message: 'This action link is invalid or expired.' },
      });
    }

    const { rows: reminderRows } = await client.query(`
      SELECT r.task_id
      FROM reminders r
      JOIN tasks t ON t.id=r.task_id AND t.user_id=r.user_id
      WHERE r.id=$1 AND r.user_id=$2
      FOR UPDATE OF r,t
    `, [token.reminder_id, token.user_id]);
    const taskId = reminderRows[0]?.task_id;
    if (!taskId) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Reminder task not found.' },
      });
    }

    if (token.action === 'complete') {
      await client.query(`
        UPDATE tasks SET status='completed',completed_at=now(),updated_at=now()
        WHERE id=$1 AND user_id=$2 AND status='pending'
      `, [taskId, token.user_id]);
    } else if (token.action.startsWith('snooze')) {
      const minutes = token.action === 'snooze15' ? 15 : token.action === 'snooze60' ? 60 : 960;
      await client.query(`
        INSERT INTO reminders (task_id,user_id,remind_at,offset_minutes,channel,status,idempotency_key)
        VALUES ($1,$2,now()+($3 * interval '1 minute'),$3,'email','scheduled',$4)
        ON CONFLICT (idempotency_key) DO NOTHING
      `, [taskId, token.user_id, minutes, `${taskId}:action:${crypto.randomUUID()}`]);
      await client.query(
        "UPDATE reminders SET status='snoozed',cancelled_at=now() WHERE id=$1 AND user_id=$2",
        [token.reminder_id, token.user_id]
      );
    }

    await client.query('COMMIT');
    transactionOpen = false;
    return res.redirect('/tasks');
  } catch (error) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

// Authentication routes
app.use('/api/auth', authRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1', authMiddleware, phase2Routes);
app.use('/api/tasks', authMiddleware, taskRoutes);
app.use('/api/dashboard', authMiddleware, dashboardRoutes);
app.use('/api/v1/dashboard', authMiddleware, dashboardRoutes);
app.use('/api/v1/tasks', authMiddleware, taskRoutes);
app.use('/api/v1/habits', authMiddleware, habitRoutes);
app.use('/api/v1/focus', authMiddleware, focusRoutes);
app.use('/api', (req, res) => {
  res.status(404).json({
    status: 'error',
    message: 'API route not found.',
  });
});
app.use(errorMiddleware);

module.exports = app;
