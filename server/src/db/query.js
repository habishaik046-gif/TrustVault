import { getPool } from '../config/db.js';

/**
 * Executes a parameterized SQL query against a transaction client or the pool.
 */
export async function query(text, params = [], client = null) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new TypeError('SQL query text must be a non-empty string');
  }
  if (!Array.isArray(params)) {
    throw new TypeError('SQL query params must be an array');
  }

  const executor = client ?? getPool();
  return executor.query(text, params);
}

/**
 * Executes a parameterized SQL query and returns the first row or null.
 */
export async function queryOne(text, params = [], client = null) {
  const result = await query(text, params, client);
  return result.rows[0] ?? null;

}
/**
 * Executes a parameterized SQL query and returns all rows.
 */
export async function queryMany(text, params = [], client = null) {
  const result = await query(text, params, client);
  return result.rows;
}
