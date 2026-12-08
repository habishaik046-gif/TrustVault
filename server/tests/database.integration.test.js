import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { runMigrations } from '../migrations/migrate.js';
import { setPool, clearPool } from '../src/config/db.js';
import { withTransaction } from '../src/db/transaction.js';
import { recordAuditEvent, verifyAuditChain } from '../src/services/auditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const TEST_DB_URL = process.env.TEST_DATABASE_URL || '';
const HAS_POSTGRES = Boolean(TEST_DB_URL && !TEST_DB_URL.includes('YOUR_PASSWORD'));

describe.skipIf(!HAS_POSTGRES)('Phase 2 Real PostgreSQL Integration Tests', () => {
  let pool;

  beforeAll(async () => {
    const useSsl = process.env.DB_SSL !== 'false';
    pool = new pg.Pool({
      connectionString: TEST_DB_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });
    setPool(pool);
    await runMigrations(pool);
  });

 afterAll(async () => {
  clearPool();

  if (pool) {
    await pool.end();
  }
});

  beforeEach(async () => {
    // Clean mutable tables before each test; audit_logs is append-only so never deleted
    await pool.query('TRUNCATE document_permissions, documents, sessions, users RESTART IDENTITY CASCADE');
  });

  it('executes migrations idempotently and tracks schema_migrations', async () => {
    const appliedSecondRun = await runMigrations(pool);
    expect(appliedSecondRun).toEqual([]);

    const { rows } = await pool.query('SELECT filename FROM schema_migrations ORDER BY filename ASC');
    expect(rows.map((r) => r.filename)).toContain('001_initial_schema.sql');
    expect(rows.map((r) => r.filename)).toContain('002_constraints_and_audit_hardening.sql');
  });

  it('rolls back both document insert and audit entry when transaction fails', async () => {
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (email, full_name, password_hash, role)
       VALUES ('rollback@test.com', 'Rollback User', '$2b$12$hashplaceholder0000000000000000000000000000000000', 'user')
       RETURNING id, email`
    );

    const beforeAuditCount = Number(
      (await pool.query('SELECT COUNT(*) FROM audit_logs')).rows[0].count
    );

    const docId = '99999999-9999-4999-8999-999999999999';

    await expect(
      withTransaction(async (client) => {
        await client.query(
          `INSERT INTO documents (
             id, owner_id, title, original_filename, mime_type, size_bytes,
             storage_bucket, storage_path, sha256_checksum
           ) VALUES ($1, $2, 'Temp', 'temp.pdf', 'application/pdf', 123, 'trustvault-documents', 'rollback/temp.pdf', $3)`,
          [docId, user.id, 'b'.repeat(64)]
        );

        await recordAuditEvent(client, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'upload',
          documentId: docId,
        });

        throw new Error('Simulated failure after audit insert');
      }, pool)
    ).rejects.toThrow('Simulated failure after audit insert');

    const docCheck = await pool.query('SELECT id FROM documents WHERE id = $1', [docId]);
    expect(docCheck.rows).toHaveLength(0);

    const afterAuditCount = Number(
      (await pool.query('SELECT COUNT(*) FROM audit_logs')).rows[0].count
    );
    expect(afterAuditCount).toBe(beforeAuditCount);
  });

  it('rejects UPDATE and DELETE on audit_logs via PostgreSQL triggers', async () => {
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (email, full_name, password_hash, role)
       VALUES ('trigger@test.com', 'Trigger User', '$2b$12$hashplaceholder0000000000000000000000000000000000', 'user')
       RETURNING id, email`
    );

    const inserted = await withTransaction(
      (client) =>
        recordAuditEvent(client, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'login',
          documentId: null,
        }),
      pool
    );

    await expect(
      pool.query("UPDATE audit_logs SET action = 'delete' WHERE id = $1", [inserted.id])
    ).rejects.toThrow(/append-only/i);

    await expect(
      pool.query('DELETE FROM audit_logs WHERE id = $1', [inserted.id])
    ).rejects.toThrow(/append-only/i);
  });

  it('serializes concurrent audit writes cleanly and maintains exactly 1 entry per action', async () => {
    const { rows: [user] } = await pool.query(
      `INSERT INTO users (email, full_name, password_hash, role)
       VALUES ('concurrent@test.com', 'Concurrent User', '$2b$12$hashplaceholder0000000000000000000000000000000000', 'user')
       RETURNING id, email`
    );

    const beforeCount = Number(
      (await pool.query('SELECT COUNT(*) FROM audit_logs')).rows[0].count
    );

    const concurrency = 10;
    await Promise.all(
      Array.from({ length: concurrency }, (_, i) =>
        withTransaction(
          (client) =>
            recordAuditEvent(client, {
              actorId: user.id,
              actorEmail: user.email,
              action: 'login',
              documentId: null,
              metadata: { attempt: i },
            }),
          pool
        )
      )
    );

    const afterCount = Number(
      (await pool.query('SELECT COUNT(*) FROM audit_logs')).rows[0].count
    );
    expect(afterCount - beforeCount).toBe(concurrency);

    const integrity = await verifyAuditChain(pool);
    expect(integrity.valid).toBe(true);
  });
});
