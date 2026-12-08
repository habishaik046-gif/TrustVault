import {
  getAdminDashboardStats,
  listAllDocumentsAdmin,
  listAllUsersAdmin,
  listSystemAuditLogsAdmin,
} from '../services/adminService.js';

export async function adminStatsController(req, res, next) {
  try {
    const stats = await getAdminDashboardStats();
    return res.status(200).json(stats);
  } catch (err) {
    return next(err);
  }
}

export async function adminUsersController(req, res, next) {
  try {
    const { limit, offset } = req.validated.query;
    const users = await listAllUsersAdmin({ limit, offset });
    return res.status(200).json({ users, limit, offset });
  } catch (err) {
    return next(err);
  }
}

export async function adminDocumentsController(req, res, next) {
  try {
    const { limit, offset } = req.validated.query;
    const documents = await listAllDocumentsAdmin({ limit, offset });
    return res.status(200).json({ documents, limit, offset });
  } catch (err) {
    return next(err);
  }
}

export async function adminAuditController(req, res, next) {
  try {
    const { action, actorId, documentId, limit, offset } = req.validated.query;
    const result = await listSystemAuditLogsAdmin({
      action,
      actorId,
      documentId,
      limit,
      offset,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
