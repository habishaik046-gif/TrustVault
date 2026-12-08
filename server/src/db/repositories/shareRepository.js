import { queryOne, queryMany } from '../query.js';

export async function findShare(documentId, userId, client = null) {
  return queryOne(
    `SELECT id, document_id, user_id, granted_by, permission, created_at, updated_at
     FROM document_permissions
     WHERE document_id = $1 AND user_id = $2`,
    [documentId, userId],
    client
  );
}

export async function createShare(
  { documentId, userId, grantedBy, permission },
  client
) {
  return queryOne(
    `INSERT INTO document_permissions (document_id, user_id, granted_by, permission)
     VALUES ($1, $2, $3, $4)
     RETURNING id, document_id, user_id, granted_by, permission, created_at, updated_at`,
    [documentId, userId, grantedBy, permission],
    client
  );
}

export async function listSharesByDocument(documentId, client = null) {
  return queryMany(
    `SELECT dp.id, dp.document_id, dp.user_id, u.email AS user_email,
            u.full_name AS user_name, dp.granted_by, dp.permission,
            dp.created_at, dp.updated_at
     FROM document_permissions dp
     JOIN users u ON u.id = dp.user_id
     WHERE dp.document_id = $1
     ORDER BY dp.created_at DESC`,
    [documentId],
    client
  );
}

export async function deleteShare(documentId, userId, client) {
  return queryOne(
    `DELETE FROM document_permissions
     WHERE document_id = $1 AND user_id = $2
     RETURNING id, document_id, user_id, permission`,
    [documentId, userId],
    client
  );
}

export async function getShareStats(client = null) {
  return queryOne(
    `SELECT
       COUNT(*)::int AS total_shares,
       COUNT(*) FILTER (WHERE permission = 'view')::int AS view_shares,
       COUNT(*) FILTER (WHERE permission = 'download')::int AS download_shares
     FROM document_permissions`,
    [],
    client
  );
}
