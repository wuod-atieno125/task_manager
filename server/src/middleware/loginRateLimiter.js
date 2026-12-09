const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const pool = require('../config/database');

const windowMs = Number(process.env.LOGIN_RATE_WINDOW_MS || 15 * 60 * 1000);

class PostgresLoginAttemptStore {
  constructor(windowMilliseconds) {
    this.windowMilliseconds = windowMilliseconds;
  }

  async init() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS login_attempts (
        key text PRIMARY KEY,
        hits integer NOT NULL DEFAULT 0,
        reset_at timestamptz NOT NULL
      )
    `);
  }

  async increment(key) {
    const resetAt = new Date(Date.now() + this.windowMilliseconds);
    const { rows } = await pool.query(
      `
        INSERT INTO login_attempts (key, hits, reset_at)
        VALUES ($1, 1, $2)
        ON CONFLICT (key) DO UPDATE
        SET
          hits = CASE
            WHEN login_attempts.reset_at <= now() THEN 1
            ELSE login_attempts.hits + 1
          END,
          reset_at = CASE
            WHEN login_attempts.reset_at <= now() THEN $2
            ELSE login_attempts.reset_at
          END
        RETURNING hits, reset_at
      `,
      [key, resetAt]
    );
    return {
      totalHits: rows[0].hits,
      resetTime: new Date(rows[0].reset_at),
    };
  }

  async get(key) {
    const { rows } = await pool.query(
      'SELECT hits, reset_at FROM login_attempts WHERE key = $1',
      [key]
    );
    if (!rows[0] || new Date(rows[0].reset_at) <= new Date()) return undefined;
    return {
      totalHits: rows[0].hits,
      resetTime: new Date(rows[0].reset_at),
    };
  }

  async decrement(key) {
    await pool.query(
      'UPDATE login_attempts SET hits = GREATEST(hits - 1, 0) WHERE key = $1',
      [key]
    );
  }

  async resetKey(key) {
    await pool.query('DELETE FROM login_attempts WHERE key = $1', [key]);
  }

  async resetAll() {
    await pool.query('DELETE FROM login_attempts');
  }
}

const loginAttemptStore = new PostgresLoginAttemptStore(windowMs);

const loginRateLimiter = rateLimit({
  windowMs,
  limit: Number(process.env.LOGIN_RATE_LIMIT || 5),
  store: loginAttemptStore,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : 'unknown';
    return `${ipKeyGenerator(req.ip)}|${email}`;
  },
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    res.status(429).json({
      status: 'error',
      message: 'Too many login attempts. Please wait before trying again.',
    });
  },
});

module.exports = loginRateLimiter;
