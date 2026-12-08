import { verifyAuditChain } from '../services/auditService.js';
import {
  getAuditLogsByDocument,
  getAuditLogsForActor,
} from '../services/auditQueryService.js';

export async function listAuditLogsController(req, res, next) {
  try {
    const { action, actorId, documentId, limit, offset } = req.validated.query;
    const result = await getAuditLogsForActor({
      actor: req.actor,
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

export async function getDocumentAuditLogsController(req, res, next) {
  try {
    const { limit, offset } = req.validated.query;
    const result = await getAuditLogsByDocument({
      documentId: req.document.id,
      limit,
      offset,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function verifyAuditChainController(req, res, next) {
  try {
    const verification = await verifyAuditChain();
    return res.status(200).json(verification);
  } catch (err) {
    return next(err);
  }
}
