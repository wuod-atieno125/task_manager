const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const crypto = require('node:crypto');
const pool = require('../config/database');

const windowMs = Number(process.env.LOGIN_RATE_WINDOW_MS || 15 * 60 * 1000);
const pairLimit = Number(process.env.LOGIN_RATE_LIMIT || 5);
const accountLimit = Number(process.env.LOGIN_ACCOUNT_RATE_LIMIT || 10);
const ipLimit = Number(process.env.LOGIN_IP_RATE_LIMIT || 30);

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

function hashedKey(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function getLoginRateLimitKeys(req) {
  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : 'unknown';
  const ip = ipKeyGenerator(req.ip);
  return {
    pair: hashedKey(`pair:${ip}:${email}`),
    account: hashedKey(`account:${email}`),
    ip: hashedKey(`ip:${ip}`),
  };
}

function createLoginRateLimiter(limit, keyGenerator) {
  return rateLimit({
    windowMs,
    limit,
    store: new PostgresLoginAttemptStore(windowMs),
    keyGenerator,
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
}

const loginRateLimiters = [
  createLoginRateLimiter(pairLimit, (req) => getLoginRateLimitKeys(req).pair),
  createLoginRateLimiter(accountLimit, (req) => getLoginRateLimitKeys(req).account),
  createLoginRateLimiter(ipLimit, (req) => getLoginRateLimitKeys(req).ip),
];

module.exports = { loginRateLimiters, getLoginRateLimitKeys };
