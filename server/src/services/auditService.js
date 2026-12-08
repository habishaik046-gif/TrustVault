import { getPool } from '../config/db.js';
import { computeAuditHash, GENESIS_AUDIT_HASH, timingSafeCompare } from '../utils/crypto.js';

const AUDIT_ADVISORY_LOCK_KEY = 987654321;

export const VALID_AUDIT_ACTIONS = new Set([
  'register',
  'login',
  'logout',
  'upload',
  'view',
  'download',
  'share',
  'revoke',
  'delete',
]);

const DOCUMENT_REQUIRED_ACTIONS = new Set([
  'upload',
  'view',
  'download',
  'share',
  'revoke',
  'delete',
]);

/**
 * Appends a single tamper-evident audit record inside an existing DB transaction.
 * Serializes concurrent writes with pg_advisory_xact_lock so the SHA-256 hash
 * chain remains strictly linear and rolls back cleanly if the action fails.
 */
export async function recordAuditEvent(
  client,
  {
    actorId = null,
    actorEmail,
    action,
    documentId = null,
    targetUserId = null,
    metadata = {},
  }
) {
  if (!client || typeof client.query !== 'function') {
    throw new TypeError('recordAuditEvent requires an active PostgreSQL transaction client');
  }
  if (!VALID_AUDIT_ACTIONS.has(action)) {
    throw new Error(`Invalid audit action: ${action}`);
  }
  if (!actorEmail || typeof actorEmail !== 'string') {
    throw new Error('actorEmail is required for audit logging');
  }
  if (DOCUMENT_REQUIRED_ACTIONS.has(action) && !documentId) {
    throw new Error(`documentId is required for audit action "${action}"`);
  }

  // Acquire transaction-scoped advisory lock so concurrent requests never fork prev_hash
  await client.query('SELECT pg_advisory_xact_lock($1)', [AUDIT_ADVISORY_LOCK_KEY]);

  const latestResult = await client.query(
    'SELECT curr_hash FROM audit_logs ORDER BY id DESC LIMIT 1'
  );
  const prevHash = latestResult.rows[0]?.curr_hash ?? GENESIS_AUDIT_HASH;

  const createdAt = new Date();
  const timestampIso = createdAt.toISOString();

  const currHash = computeAuditHash({
    prevHash,
    actorId,
    actorEmail,
    action,
    documentId,
    targetUserId,
    metadata,
    timestampIso,
  });

  const insertResult = await client.query(
    `INSERT INTO audit_logs (
       actor_id,
       actor_email,
       action,
       document_id,
       target_user_id,
       metadata,
       created_at,
       prev_hash,
       curr_hash
     )
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::timestamptz, $8, $9)
     RETURNING id, event_uuid, actor_id, actor_email, action, document_id,
               target_user_id, metadata, created_at, prev_hash, curr_hash`,
    [
      actorId,
      actorEmail,
      action,
      documentId,
      targetUserId,
      JSON.stringify(metadata ?? {}),
      timestampIso,
      prevHash,
      currHash,
    ]
  );

  return insertResult.rows[0];
}

/**
 * Verifies the entire SHA-256 hash chain across audit_logs in ascending order.
 */
export async function verifyAuditChain(executor = null) {
  const db = executor ?? getPool();
  const { rows } = await db.query(
    `SELECT id, actor_id, actor_email, action, document_id, target_user_id,
            metadata, created_at, prev_hash, curr_hash
     FROM audit_logs
     ORDER BY id ASC`
  );

  let expectedPrevHash = GENESIS_AUDIT_HASH;

  for (const row of rows) {
    if (!timingSafeCompare(row.prev_hash, expectedPrevHash)) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: row.id,
        reason: `prev_hash mismatch at audit_logs.id=${row.id}`,
      };
    }

    const expectedCurrHash = computeAuditHash({
      prevHash: row.prev_hash,
      actorId: row.actor_id,
      actorEmail: row.actor_email,
      action: row.action,
      documentId: row.document_id,
      targetUserId: row.target_user_id,
      metadata: row.metadata ?? {},
      timestampIso: new Date(row.created_at).toISOString(),
    });

    if (!timingSafeCompare(row.curr_hash, expectedCurrHash)) {
      return {
        valid: false,
        totalEntries: rows.length,
        brokenAtId: row.id,
        reason: `curr_hash mismatch at audit_logs.id=${row.id}`,
      };
    }

    expectedPrevHash = row.curr_hash;
  }

  return {
    valid: true,
    totalEntries: rows.length,
    brokenAtId: null,
    reason: null,
  };
}
