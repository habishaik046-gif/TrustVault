import crypto from 'node:crypto';
import { withTransaction } from '../db/transaction.js';
import {
  createDocument,
  deleteDocumentById,
  listOwnedDocuments,
  listSharedWithUserDocuments,
} from '../db/repositories/documentRepository.js';
import { recordAuditEvent } from './auditService.js';
import {
  deletePrivateObject,
  downloadPrivateObject,
  uploadPrivateObject,
} from './storageService.js';
import { sha256Hex } from '../utils/crypto.js';
import { ForbiddenError, NotFoundError } from '../utils/errors.js';

/**
 * Strips internal storage bucket/path fields so they are NEVER leaked to clients.
 */
export function sanitizeDocumentForClient(doc) {
  if (!doc) return null;
  const sanitized = {
    id: doc.id,
    ownerId: doc.owner_id,
    title: doc.title,
    description: doc.description ?? '',
    originalFilename: doc.original_filename,
    mimeType: doc.mime_type,
    sizeBytes: Number(doc.size_bytes),
    sha256Checksum: doc.sha256_checksum,
    isPrivate: Boolean(doc.is_private),
    createdAt: doc.created_at,
    updatedAt: doc.updated_at,
  };

  if (doc.owner_email !== undefined) sanitized.ownerEmail = doc.owner_email;
  if (doc.owner_name !== undefined) sanitized.ownerName = doc.owner_name;
  if (doc.share_count !== undefined) sanitized.shareCount = Number(doc.share_count);
  if (doc.permission !== undefined) sanitized.permission = doc.permission;
  if (doc.shared_at !== undefined) sanitized.sharedAt = doc.shared_at;

  return sanitized;
}

export async function uploadDocument({ actor, title, description = '', file }) {
  const documentId = crypto.randomUUID();
  const uniqueKey = crypto.randomUUID();
  const storagePath = `${actor.id}/${documentId}/${uniqueKey}-${file.sanitizedFilename}`;
  const sha256Checksum = sha256Hex(file.buffer);

  const { bucket } = await uploadPrivateObject({
    storagePath,
    buffer: file.buffer,
    mimeType: file.mimetype,
  });

  try {
    const created = await withTransaction(async (client) => {
      const doc = await createDocument(
        {
          id: documentId,
          ownerId: actor.id,
          title,
          description,
          originalFilename: file.sanitizedFilename,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          storageBucket: bucket,
          storagePath,
          sha256Checksum,
        },
        client
      );

      await recordAuditEvent(client, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'upload',
        documentId: doc.id,
        metadata: {
          title: doc.title,
          originalFilename: doc.original_filename,
          mimeType: doc.mime_type,
          sizeBytes: Number(doc.size_bytes),
        },
      });

      return doc;
    });

    return sanitizeDocumentForClient(created);
  } catch (err) {
    // Compensating cleanup if DB insert or audit logging fails
    await deletePrivateObject({ bucket, storagePath }).catch(() => {});
    throw err;
  }
}

export async function listDocumentsForUser(actorId, scope = 'all') {
  if (scope === 'owned') {
    const owned = await listOwnedDocuments(actorId);
    return { owned: owned.map(sanitizeDocumentForClient), sharedWithMe: [] };
  }
  if (scope === 'shared') {
    const shared = await listSharedWithUserDocuments(actorId);
    return { owned: [], sharedWithMe: shared.map(sanitizeDocumentForClient) };
  }

  const [owned, shared] = await Promise.all([
    listOwnedDocuments(actorId),
    listSharedWithUserDocuments(actorId),
  ]);

  return {
    owned: owned.map(sanitizeDocumentForClient),
    sharedWithMe: shared.map(sanitizeDocumentForClient),
  };
}

export async function deleteDocument({ actor, document }) {
  return withTransaction(async (client) => {
    const deleted = await deleteDocumentById(document.id, client);
    if (!deleted) {
      throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    await recordAuditEvent(client, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'delete',
      documentId: deleted.id,
      metadata: {
        title: deleted.title,
        originalFilename: deleted.original_filename,
      },
    });

    await deletePrivateObject({
      bucket: deleted.storage_bucket,
      storagePath: deleted.storage_path,
    });

    return { deletedId: deleted.id };
  });
}

/**
 * Re-verifies current authorization inside a transaction, retrieves bytes from
 * private storage, and logs exactly one view/download audit record on success.
 */
export async function fetchDocumentContentWithAudit({ actor, document, mode }) {
  if (mode !== 'view' && mode !== 'download') {
    throw new Error(`Invalid document access mode: ${mode}`);
  }

  return withTransaction(async (client) => {
    const freshDocResult = await client.query(
      `SELECT id, owner_id, title, original_filename, mime_type, size_bytes,
              storage_bucket, storage_path
       FROM documents
       WHERE id = $1`,
      [document.id]
    );
    const freshDoc = freshDocResult.rows[0];
    if (!freshDoc) {
      throw new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND');
    }

    const isOwner = freshDoc.owner_id === actor.id;
    let grantedPermission = 'download';

    if (!isOwner) {
      const shareResult = await client.query(
        `SELECT permission
         FROM document_permissions
         WHERE document_id = $1 AND user_id = $2
         FOR SHARE`,
        [freshDoc.id, actor.id]
      );
      const share = shareResult.rows[0];
      if (!share) {
        throw new ForbiddenError(
          'You do not have permission to access this document',
          'DOCUMENT_ACCESS_DENIED'
        );
      }
      if (mode === 'download' && share.permission !== 'download') {
        throw new ForbiddenError(
          'View-only permission does not allow downloading this document',
          'DOWNLOAD_NOT_PERMITTED'
        );
      }
      grantedPermission = share.permission;
    }

    const fileBuffer = await downloadPrivateObject({
      bucket: freshDoc.storage_bucket,
      storagePath: freshDoc.storage_path,
    });

    await recordAuditEvent(client, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: mode,
      documentId: freshDoc.id,
      metadata: {
        accessType: isOwner ? 'owner' : grantedPermission,
        originalFilename: freshDoc.original_filename,
      },
    });

    return {
      buffer: fileBuffer,
      document: freshDoc,
    };
  });
}
