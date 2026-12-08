import { queryOne, queryMany } from '../query.js';

export async function createDocument(
  {
    id,
    ownerId,
    title,
    description,
    originalFilename,
    mimeType,
    sizeBytes,
    storageBucket,
    storagePath,
    sha256Checksum,
  },
  client
) {
  return queryOne(
    `INSERT INTO documents (
       id, owner_id, title, description, original_filename, mime_type,
       size_bytes, storage_bucket, storage_path, sha256_checksum, is_private
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
     RETURNING id, owner_id, title, description, original_filename, mime_type,
               size_bytes, sha256_checksum, is_private, created_at, updated_at`,
    [
      id,
      ownerId,
      title,
      description,
      originalFilename,
      mimeType,
      sizeBytes,
      storageBucket,
      storagePath,
      sha256Checksum,
    ],
    client
  );
}

export async function findDocumentById(documentId, client = null) {
  return queryOne(
    `SELECT d.id, d.owner_id, u.email AS owner_email, u.full_name AS owner_name,
            d.title, d.description, d.original_filename, d.mime_type,
            d.size_bytes, d.storage_bucket, d.storage_path, d.sha256_checksum,
            d.is_private, d.created_at, d.updated_at
     FROM documents d
     JOIN users u ON u.id = d.owner_id
     WHERE d.id = $1`,
    [documentId],
    client
  );
}

export async function listOwnedDocuments(ownerId, client = null) {
  return queryMany(
    `SELECT d.id, d.owner_id, d.title, d.description, d.original_filename,
            d.mime_type, d.size_bytes, d.sha256_checksum, d.is_private,
            d.created_at, d.updated_at,
            COUNT(dp.id)::int AS share_count
     FROM documents d
     LEFT JOIN document_permissions dp ON dp.document_id = d.id
     WHERE d.owner_id = $1
     GROUP BY d.id
     ORDER BY d.created_at DESC`,
    [ownerId],
    client
  );
}

export async function listSharedWithUserDocuments(userId, client = null) {
  return queryMany(
    `SELECT d.id, d.owner_id, u.email AS owner_email, u.full_name AS owner_name,
            d.title, d.description, d.original_filename, d.mime_type,
            d.size_bytes, d.sha256_checksum, d.is_private,
            d.created_at, d.updated_at,
            dp.permission, dp.created_at AS shared_at
     FROM document_permissions dp
     JOIN documents d ON d.id = dp.document_id
     JOIN users u ON u.id = d.owner_id
     WHERE dp.user_id = $1
     ORDER BY dp.created_at DESC`,
    [userId],
    client
  );
}

export async function deleteDocumentById(documentId, client) {
  return queryOne(
    `DELETE FROM documents
     WHERE id = $1
     RETURNING id, owner_id, title, original_filename, storage_bucket, storage_path`,
    [documentId],
    client
  );
}

export async function listAllDocumentsForAdmin({ limit = 50, offset = 0 }, client = null) {
  return queryMany(
    `SELECT d.id, d.owner_id, u.email AS owner_email, u.full_name AS owner_name,
            d.title, d.original_filename, d.mime_type, d.size_bytes,
            d.sha256_checksum, d.is_private, d.created_at, d.updated_at,
            COUNT(dp.id)::int AS share_count
     FROM documents d
     JOIN users u ON u.id = d.owner_id
     LEFT JOIN document_permissions dp ON dp.document_id = d.id
     GROUP BY d.id, u.email, u.full_name
     ORDER BY d.created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset],
    client
  );
}

export async function getDocumentStats(client = null) {
  return queryOne(
    `SELECT
       COUNT(*)::int AS total_documents,
       COALESCE(SUM(size_bytes), 0)::bigint AS total_bytes
     FROM documents`,
    [],
    client
  );
}
