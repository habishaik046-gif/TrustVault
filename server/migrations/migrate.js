import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIGRATION_LOCK_KEY = 481516234;

function computeSha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export async function ensureMigrationTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename VARCHAR(255) NOT NULL UNIQUE,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function listMigrationFiles(migrationsDir = __dirname) {
  const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /^\d+_.+\.sql$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

export async function getMigrationStatus(pool, migrationsDir = __dirname) {
  const client = await pool.connect();
  try {
    await ensureMigrationTable(client);
    const { rows } = await client.query(
      'SELECT filename, checksum, applied_at FROM schema_migrations ORDER BY filename ASC'
    );
    const appliedMap = new Map(rows.map((r) => [r.filename, r]));
    const files = await listMigrationFiles(migrationsDir);

    const status = [];
    for (const filename of files) {
      const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
      const checksum = computeSha256(sql);
      const record = appliedMap.get(filename);
      status.push({
        filename,
        applied: Boolean(record),
        appliedAt: record?.applied_at ?? null,
        checksumMatch: record ? record.checksum === checksum : null,
      });
    }
    return status;
  } finally {
    client.release();
  }
}

export async function runMigrations(pool, migrationsDir = __dirname) {
  const client = await pool.connect();
  const appliedNow = [];

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    await ensureMigrationTable(client);

    const { rows } = await client.query(
      'SELECT filename, checksum FROM schema_migrations'
    );
    const appliedMap = new Map(rows.map((r) => [r.filename, r.checksum]));
    const files = await listMigrationFiles(migrationsDir);

    for (const filename of files) {
      const filePath = path.join(migrationsDir, filename);
      const sql = await fs.readFile(filePath, 'utf8');
      const checksum = computeSha256(sql);

      if (appliedMap.has(filename)) {
        const existingChecksum = appliedMap.get(filename);
        if (existingChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${filename}. Applied migrations must not be modified.`
          );
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
          [filename, checksum]
        );
        await client.query('COMMIT');
        appliedNow.push(filename);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${filename} failed: ${err.message}`, { cause: err });
      }
    }

    return appliedNow;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

async function main() {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('Error: DATABASE_URL is missing. Set it in server/.env before migrating.');
    process.exit(1);
  }

  const useSsl = process.env.DB_SSL !== 'false';
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  });

  try {
    const isStatusOnly = process.argv.includes('--status');
    if (isStatusOnly) {
      const status = await getMigrationStatus(pool);
      console.table(status);
      return;
    }

    const applied = await runMigrations(pool);
    if (applied.length === 0) {
      console.log('Database is up to date. No pending migrations.');
    } else {
      console.log('Applied migrations:', applied.join(', '));
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error('Migration failed:', err.message);
    process.exit(1);
  });
}
