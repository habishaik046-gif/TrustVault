import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { getEnv } from './env.js';
import { getPool } from './db.js';

const PgSessionStore = connectPgSimple(session);

/**
 * Computes consistent cookie flags for session issuance and logout clearing.
 * In production on cross-origin hosts (e.g. Render Static Site + Render Web Service),
 * SameSite=None + Secure=true is required for browsers to send HttpOnly cookies.
 */
export function getSessionCookieOptions(envOverride = null) {
  const env = envOverride ?? getEnv();
  const isProd = env.NODE_ENV === 'production';
  const sameSite = env.SESSION_COOKIE_SAMESITE ?? (isProd ? 'none' : 'lax');
  const secure = isProd || sameSite === 'none';

  return {
    httpOnly: true,
    sameSite,
    secure,
    maxAge: env.SESSION_MAX_AGE_MS,
    path: '/',
  };
}

/**
 * Creates PostgreSQL-backed Express session middleware with secure cookie flags.
 */
export function createSessionMiddleware(poolOverride = null, envOverride = null) {
  const env = envOverride ?? getEnv();
  const pool = poolOverride ?? getPool();
  const isProd = env.NODE_ENV === 'production';

  const store = new PgSessionStore({
    pool,
    tableName: 'sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 60 * 15, // prune expired sessions every 15 minutes
  });

  return session({
    store,
    name: env.SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    proxy: isProd,
    cookie: getSessionCookieOptions(env),
  });
}
