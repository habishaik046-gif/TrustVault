import { queryOne } from '../db/query.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function extractValidatedDocumentId(req, paramName) {
  const docId = req.params?.[paramName];
  if (!docId || !UUID_REGEX.test(docId)) {
    throw new BadRequestError('Invalid document ID format', 'INVALID_DOCUMENT_ID');
  }
  return docId;
}

/**
 * Verifies the authenticated actor owns the target document (or is admin when allowAdmin is true).
 * Always derives actor identity from req.actor (set by requireAuth).
 */
export function requireDocumentOwner({ paramName = 'id', allowAdmin = false } = {}) {
  return async (req, res, next) => {
    try {
      if (!req.actor?.id) {
        return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
      }

      const documentId = extractValidatedDocumentId(req, paramName);
      const document = await queryOne(
        `SELECT id, owner_id, title, description, original_filename, mime_type,
                size_bytes, storage_bucket, storage_path, sha256_checksum, is_private,
                created_at, updated_at
         FROM documents
         WHERE id = $1`,
        [documentId]
      );

      if (!document) {
        return next(new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND'));
      }

      const isOwner = document.owner_id === req.actor.id;
      const isAuthorizedAdmin = allowAdmin && req.actor.role === 'admin';

      if (!isOwner && !isAuthorizedAdmin) {
        return next(
          new ForbiddenError(
            'Only the document owner is authorized for this operation',
            'NOT_DOCUMENT_OWNER'
          )
        );
      }

      req.document = document;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Enforces live PostgreSQL document permissions ('view' or 'download').
 * - Owners always have full access to their own documents.
 * - Shared users with 'view' permission CANNOT perform 'download'.
 * - Shared users with 'download' permission can perform both 'view' and 'download'.
 * - Revoked permissions are removed from document_permissions and fail closed immediately.
 */
export function requireDocumentPermission(requiredPermission, { paramName = 'id' } = {}) {
  if (requiredPermission !== 'view' && requiredPermission !== 'download') {
    throw new Error(`Invalid requiredPermission: ${requiredPermission}`);
  }

  return async (req, res, next) => {
    try {
      if (!req.actor?.id) {
        return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
      }

      const documentId = extractValidatedDocumentId(req, paramName);
      const document = await queryOne(
        `SELECT id, owner_id, title, description, original_filename, mime_type,
                size_bytes, storage_bucket, storage_path, sha256_checksum, is_private,
                created_at, updated_at
         FROM documents
         WHERE id = $1`,
        [documentId]
      );

      if (!document) {
        return next(new NotFoundError('Document not found', 'DOCUMENT_NOT_FOUND'));
      }

      if (document.owner_id === req.actor.id) {
        req.document = document;
        req.documentAccess = { isOwner: true, permission: 'download' };
        return next();
      }

      const share = await queryOne(
        `SELECT permission
         FROM document_permissions
         WHERE document_id = $1 AND user_id = $2`,
        [documentId, req.actor.id]
      );

      if (!share) {
        return next(
          new ForbiddenError(
            'You do not have permission to access this document',
            'DOCUMENT_ACCESS_DENIED'
          )
        );
      }

      if (requiredPermission === 'download' && share.permission !== 'download') {
        return next(
          new ForbiddenError(
            'View-only permission does not allow downloading this document',
            'DOWNLOAD_NOT_PERMITTED'
          )
        );
      }

      if (share.permission !== 'view' && share.permission !== 'download') {
        return next(new ForbiddenError('Invalid permission grant', 'DOCUMENT_ACCESS_DENIED'));
      }

      req.document = document;
      req.documentAccess = { isOwner: false, permission: share.permission };
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
