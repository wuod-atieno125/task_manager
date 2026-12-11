
require('dotenv').config();
require('./env');

const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const pool = require('./database');

const PgSessionStore = connectPgSimple(session);
const SESSION_IDLE_TIMEOUT_MS = 10 * 60 * 1000;

if (!process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET is not configured');
}

const sessionMiddleware = session({
  store: new PgSessionStore({
    pool,
    createTableIfMissing: true,
  }),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_IDLE_TIMEOUT_MS,
  },
});

module.exports = sessionMiddleware;