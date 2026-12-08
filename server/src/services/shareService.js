import { withTransaction } from '../db/transaction.js';
import { findUserByEmail, findUserById } from '../db/repositories/userRepository.js';
import {
  createShare,
  deleteShare,
  findShare,
  listSharesByDocument,
} from '../db/repositories/shareRepository.js';
import { recordAuditEvent } from './auditService.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../utils/errors.js';

export function sanitizeShare(share) {
  return {
    id: share.id,
    documentId: share.document_id,
    userId: share.user_id,
    userEmail: share.user_email,
    userName: share.user_name,
    grantedBy: share.granted_by,
    permission: share.permission,
    createdAt: share.created_at,
    updatedAt: share.updated_at,
  };
}

export async function shareDocument({
  actor,
  document,
  recipientId = null,
  recipientEmail = null,
  permission,
}) {
  const recipient = recipientId
    ? await findUserById(recipientId)
    : await findUserByEmail(recipientEmail);

  if (!recipient || !recipient.is_active) {
    throw new NotFoundError('Recipient user not found', 'RECIPIENT_NOT_FOUND');
  }

  if (recipient.id === document.owner_id) {
    throw new BadRequestError(
      'Document owner already has full access',
      'CANNOT_SHARE_WITH_OWNER'
    );
  }

  try {
    const share = await withTransaction(async (client) => {
      const existing = await findShare(document.id, recipient.id, client);
      if (existing) {
        throw new ConflictError(
          'Document is already shared with this user',
          'DUPLICATE_SHARE'
        );
      }

      const created = await createShare(
        {
          documentId: document.id,
          userId: recipient.id,
          grantedBy: actor.id,
          permission,
        },
        client
      );

      await recordAuditEvent(client, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'share',
        documentId: document.id,
        targetUserId: recipient.id,
        metadata: {
          permission,
          recipientEmail: recipient.email,
        },
      });

      return created;
    });

    return {
      ...sanitizeShare({
        ...share,
        user_email: recipient.email,
        user_name: recipient.full_name,
      }),
    };
  } catch (err) {
    if (err?.code === '23505') {
      throw new ConflictError(
        'Document is already shared with this user',
        'DUPLICATE_SHARE'
      );
    }
    throw err;
  }
}

export async function getDocumentShares(documentId) {
  const shares = await listSharesByDocument(documentId);
  return shares.map(sanitizeShare);
}

export async function revokeDocumentShare({ actor, document, targetUserId }) {
  return withTransaction(async (client) => {
    const deleted = await deleteShare(document.id, targetUserId, client);
    if (!deleted) {
      throw new NotFoundError(
        'Active share permission not found for this user',
        'SHARE_NOT_FOUND'
      );
    }

    await recordAuditEvent(client, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'revoke',
      documentId: document.id,
      targetUserId,
      metadata: {
        revokedPermission: deleted.permission,
      },
    });

    return {
      revoked: true,
      documentId: document.id,
      userId: targetUserId,
    };
  });
}
