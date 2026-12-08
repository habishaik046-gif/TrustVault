import {
  getDocumentShares,
  revokeDocumentShare,
  shareDocument,
} from '../services/shareService.js';

export async function shareDocumentController(req, res, next) {
  try {
    const { recipientId, recipientEmail, permission } = req.validated.body;
    const share = await shareDocument({
      actor: req.actor,
      document: req.document,
      recipientId,
      recipientEmail,
      permission,
    });
    return res.status(201).json({ share });
  } catch (err) {
    return next(err);
  }
}

export async function listDocumentSharesController(req, res, next) {
  try {
    const shares = await getDocumentShares(req.document.id);
    return res.status(200).json({ shares });
  } catch (err) {
    return next(err);
  }
}

export async function revokeDocumentShareController(req, res, next) {
  try {
    const { userId } = req.validated.params;
    const result = await revokeDocumentShare({
      actor: req.actor,
      document: req.document,
      targetUserId: userId,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
