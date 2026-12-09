
require('dotenv').config({ path: require('path').resolve(__dirname, '.env') });
require('./src/config/env');

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');

const sessionMiddleware = require('./src/config/session');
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
// Allow the local frontend and the deployed frontend.
const allowedOrigins = [
  'http://localhost:5173',
  process.env.CLIENT_ORIGIN,
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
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
  const token = await getActionToken(req);
  if (!token) return res.status(404).json({ error:{ code:'INVALID_TOKEN', message:'This action link is invalid or expired.' } });
  await pool.query('UPDATE email_action_tokens SET used_at=now() WHERE id=$1', [token.id]);
  const reminder = await pool.query('SELECT task_id FROM reminders WHERE id=$1 AND user_id=$2', [token.reminder_id, token.user_id]);
  const taskId = reminder.rows[0]?.task_id;
  if (!taskId) return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Reminder task not found.' } });
  if (token.action === 'complete') {
    await pool.query(`
      UPDATE tasks SET status='completed',completed_at=now(),updated_at=now()
      WHERE id=$1 AND user_id=$2 AND status='pending'
    `, [taskId, token.user_id]);
  } else if (token.action.startsWith('snooze')) {
    const minutes = token.action === 'snooze15' ? 15 : token.action === 'snooze60' ? 60 : 960;
    await pool.query(`
      INSERT INTO reminders (task_id,user_id,remind_at,offset_minutes,channel,status,idempotency_key)
      VALUES ($1,$2,now()+($3 * interval '1 minute'),$3,'email','scheduled',$4)
      ON CONFLICT (idempotency_key) DO NOTHING
    `, [taskId, token.user_id, minutes, `${taskId}:action:${crypto.randomUUID()}`]);
    await pool.query("UPDATE reminders SET status='snoozed',cancelled_at=now() WHERE id=$1", [token.reminder_id]);
  }
  res.redirect('/tasks');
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
