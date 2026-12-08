import {
  countUsers,
  listUsersForAdmin,
} from '../db/repositories/userRepository.js';
import {
  getDocumentStats,
  listAllDocumentsForAdmin,
} from '../db/repositories/documentRepository.js';
import { getShareStats } from '../db/repositories/shareRepository.js';
import { getAuditStats, listAuditLogsForAdmin } from '../db/repositories/auditRepository.js';
import { verifyAuditChain } from './auditService.js';
import { sanitizeDocumentForClient } from './documentService.js';
import { sanitizeAuditEntry } from './auditQueryService.js';

export async function getAdminDashboardStats() {
  const [users, documents, shares, audit, chainIntegrity] = await Promise.all([
    countUsers(),
    getDocumentStats(),
    getShareStats(),
    getAuditStats(),
    verifyAuditChain(),
  ]);

  return {
    users: {
      total: users.total_users,
      active: users.active_users,
      admins: users.admin_users,
    },
    documents: {
      total: documents.total_documents,
      totalBytes: Number(documents.total_bytes),
    },
    shares: {
      total: shares.total_shares,
      view: shares.view_shares,
      download: shares.download_shares,
    },
    audit,
    chainIntegrity,
  };
}

export async function listAllUsersAdmin({ limit = 50, offset = 0 }) {
  const users = await listUsersForAdmin({ limit, offset });
  return users.map((u) => ({
    id: u.id,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    isActive: u.is_active,
    createdAt: u.created_at,
  }));
}

export async function listAllDocumentsAdmin({ limit = 50, offset = 0 }) {
  const docs = await listAllDocumentsForAdmin({ limit, offset });
  return docs.map(sanitizeDocumentForClient);
}

export async function listSystemAuditLogsAdmin({ action, actorId, documentId, limit, offset }) {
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
