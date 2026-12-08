import {
  getAuditStats,
  listAuditLogsForAdmin,
  listAuditLogsForDocument,
  listAuditLogsForOwner,
} from '../db/repositories/auditRepository.js';
import { findDocumentById } from '../db/repositories/documentRepository.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

export function sanitizeAuditEntry(row) {
  return {
    id: Number(row.id),
    eventUuid: row.event_uuid,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    action: row.action,
    documentId: row.document_id,
    targetUserId: row.target_user_id,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
    prevHash: row.prev_hash,
    currHash: row.curr_hash,
  };
}

export async function getAuditLogsForActor({
  actor,
  action = null,
  actorId = null,
  documentId = null,
  limit = 50,
  offset = 0,
}) {
  if (actor.role === 'admin') {
    const result = await listAuditLogsForAdmin({
      action,
      actorId,
      documentId,
      limit,
      offset,
    });
    return {
      logs: result.rows.map(sanitizeAuditEntry),
      total: result.total,
      limit,
      offset,
    };
  }

  // Non-admins cannot filter by another actorId
  if (actorId && actorId !== actor.id) {
    throw new ForbiddenError(
      'You are not authorized to inspect another user’s audit logs',
      'AUDIT_ACCESS_DENIED'
    );
  }

  // If filtering by documentId, verify ownership before returning any records
  if (documentId) {
    const doc = await findDocumentById(documentId);
    if (!doc) {
      throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
    }
    if (doc.owner_id !== actor.id) {
      throw new ForbiddenError(
        'Only the document owner can inspect this document’s audit logs',
        'AUDIT_ACCESS_DENIED'
      );
    }
  }

  const result = await listAuditLogsForOwner(actor.id, {
    action,
    documentId,
    limit,
    offset,
  });

  return {
    logs: result.rows.map(sanitizeAuditEntry),
    total: result.total,
    limit,
    offset,
  };
}

export async function getAuditLogsByDocument({ documentId, limit = 50, offset = 0 }) {
  const result = await listAuditLogsForDocument(documentId, { limit, offset });
  return {
    logs: result.rows.map(sanitizeAuditEntry),
    total: result.total,
    limit,
    offset,
  };
}

export async function getAuditSummaryStats() {
  return getAuditStats();
}
