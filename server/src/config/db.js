
import pg from 'pg';
import { getEnv } from './env.js';

let poolInstance = null;

/**
 * Creates a PostgreSQL connection pool.
 */
export function createPool(customConfig = null) {
  const env = customConfig ?? getEnv();

  const pool = new pg.Pool({
    connectionString: env.DATABASE_URL,
    ssl: env.DB_SSL ? { rejectUnauthorized: false } : false,
    max: 15,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  pool.on('error', (err) => {
    console.error('[DB Pool Error]', err.message);
  });

  return pool;
}

/**
 * Returns the shared PostgreSQL connection pool.
 */
export function getPool() {
  if (!poolInstance) {
    poolInstance = createPool();
  }

  return poolInstance;
}

/**
 * Sets a custom PostgreSQL pool.
 * Mainly used for testing.
 */
export function setPool(customPool) {
  poolInstance = customPool;
}

/**
 * Clears the shared pool reference without closing the connection.
 * Useful when a test manages and closes its own pool.
 */
export function clearPool() {
  poolInstance = null;
}

/**
 * Closes the shared PostgreSQL connection pool.
 */
export async function closePool() {
  if (poolInstance) {
    const closing = poolInstance;
    poolInstance = null;
    await closing.end();
  }
}
