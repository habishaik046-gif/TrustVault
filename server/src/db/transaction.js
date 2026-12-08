import { getPool } from '../config/db.js';

/**
 * Runs work inside a PostgreSQL transaction (BEGIN / COMMIT / ROLLBACK).
 * Ensures the connection is always released back to the pool.
 */
export async function withTransaction(work, poolOverride = null) {
  const pool = poolOverride ?? getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
