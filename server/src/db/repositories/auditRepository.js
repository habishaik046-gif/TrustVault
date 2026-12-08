import { queryMany, queryOne } from '../query.js';

export async function listAuditLogsForAdmin(
  { action = null, actorId = null, documentId = null, limit = 50, offset = 0 },
  client = null
) {
  const conditions = [];
  const params = [];

  if (action) {
    params.push(action);
    conditions.push(`a.action = $${params.length}`);
  }
  if (actorId) {
    params.push(actorId);
    conditions.push(`a.actor_id = $${params.length}`);
  }
  if (documentId) {
    params.push(documentId);
    conditions.push(`a.document_id = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await queryOne(
    `SELECT COUNT(*)::int AS total FROM audit_logs a ${whereClause}`,
    params,
    client
  );

  const listParams = [...params, limit, offset];
  const rows = await queryMany(
    `SELECT a.id, a.event_uuid, a.actor_id, a.actor_email, a.action,
            a.document_id, a.target_user_id, a.metadata, a.created_at,
            a.prev_hash, a.curr_hash
     FROM audit_logs a
     ${whereClause}
     ORDER BY a.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
    client
  );

  return { rows, total: countRow?.total ?? 0 };
}

export async function listAuditLogsForOwner(
  ownerId,
  { action = null, documentId = null, limit = 50, offset = 0 },
  client = null
) {
  const params = [ownerId];
  // Strictly scope to documents owned by ownerId, or the actor's own non-document auth events
  const conditions = [
    `(d.owner_id = $1 OR (a.actor_id = $1 AND a.document_id IS NULL))`,
  ];

  if (action) {
    params.push(action);
    conditions.push(`a.action = $${params.length}`);
  }
  if (documentId) {
    params.push(documentId);
    conditions.push(`a.document_id = $${params.length}`);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  const countRow = await queryOne(
    `SELECT COUNT(*)::int AS total
     FROM audit_logs a
     LEFT JOIN documents d ON d.id = a.document_id
     ${whereClause}`,
    params,
    client
  );

  const listParams = [...params, limit, offset];
  const rows = await queryMany(
    `SELECT a.id, a.event_uuid, a.actor_id, a.actor_email, a.action,
            a.document_id, a.target_user_id, a.metadata, a.created_at,
            a.prev_hash, a.curr_hash
     FROM audit_logs a
     LEFT JOIN documents d ON d.id = a.document_id
     ${whereClause}
     ORDER BY a.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
    client
  );

  return { rows, total: countRow?.total ?? 0 };
}

export async function listAuditLogsForDocument(
  documentId,
  { limit = 50, offset = 0 },
  client = null
) {
  const countRow = await queryOne(
    `SELECT COUNT(*)::int AS total
     FROM audit_logs
     WHERE document_id = $1`,
    [documentId],
    client
  );

  const rows = await queryMany(
    `SELECT id, event_uuid, actor_id, actor_email, action, document_id,
            target_user_id, metadata, created_at, prev_hash, curr_hash
     FROM audit_logs
     WHERE document_id = $1
     ORDER BY id DESC
     LIMIT $2 OFFSET $3`,
    [documentId, limit, offset],
    client
  );

  return { rows, total: countRow?.total ?? 0 };
}

export async function getAuditStats(client = null) {
  const totals = await queryOne(
    `SELECT COUNT(*)::int AS total_events FROM audit_logs`,
    [],
    client
  );
  const byAction = await queryMany(
    `SELECT action, COUNT(*)::int AS count
     FROM audit_logs
     GROUP BY action
     ORDER BY count DESC`,
    [],
    client
  );
  return {
    totalEvents: totals?.total_events ?? 0,
    byAction,
  };
}
