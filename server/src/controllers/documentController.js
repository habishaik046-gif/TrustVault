import {
  deleteDocument,
  fetchDocumentContentWithAudit,
  listDocumentsForUser,
  sanitizeDocumentForClient,
  uploadDocument,
} from '../services/documentService.js';
import { findDocumentById } from '../db/repositories/documentRepository.js';

export async function uploadDocumentController(req, res, next) {
  try {
    const { title, description } = req.validated.body;
    const created = await uploadDocument({
      actor: req.actor,
      title,
      description,
      file: req.file,
    });

    return res.status(201).json({ document: created });
  } catch (err) {
    return next(err);
  }
}

export async function listDocumentsController(req, res, next) {
  try {
    const { scope } = req.validated.query;
    const result = await listDocumentsForUser(req.actor.id, scope);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getDocumentDetailsController(req, res, next) {
  try {
    const enriched = await findDocumentById(req.document.id);
    return res.status(200).json({
      document: sanitizeDocumentForClient(enriched ?? req.document),
      access: req.documentAccess,
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteDocumentController(req, res, next) {
  try {
    const result = await deleteDocument({
      actor: req.actor,
      document: req.document,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

function sendDocumentStream(res, { buffer, document }, disposition) {
  const safeHeaderFilename = document.original_filename.replace(/["\r\n]/g, '_');
  res.set({
    'Content-Type': document.mime_type,
    'Content-Length': String(buffer.length),
    'Content-Disposition': `${disposition}; filename="${safeHeaderFilename}"`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "script-src 'none'; base-uri 'none'; form-action 'none'",
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    Pragma: 'no-cache',
  });
  return res.status(200).send(buffer);
}

export async function viewDocumentController(req, res, next) {
  try {
    const result = await fetchDocumentContentWithAudit({
      actor: req.actor,
      document: req.document,
      mode: 'view',
    });
    return sendDocumentStream(res, result, 'inline');
  } catch (err) {
    return next(err);
  }
}

export async function downloadDocumentController(req, res, next) {
  try {
    const result = await fetchDocumentContentWithAudit({
      actor: req.actor,
      document: req.document,
      mode: 'download',
    });
    return sendDocumentStream(res, result, 'attachment');
  } catch (err) {
    return next(err);
  }
}
