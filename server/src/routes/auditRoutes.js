import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/authorizeAdmin.js';
import { requireDocumentOwner } from '../middleware/documentAuth.js';
import { validate } from '../middleware/validate.js';
import {
  getDocumentAuditLogsController,
  listAuditLogsController,
  verifyAuditChainController,
} from '../controllers/auditController.js';
import {
  documentIdParamSchema,
  paginationQuerySchema,
  uuidSchema,
} from '../utils/validators.js';

const auditActionEnum = z.enum([
  'register',
  'login',
  'logout',
  'upload',
  'view',
  'download',
  'share',
  'revoke',
  'delete',
]);

const listAuditQuerySchema = paginationQuerySchema.extend({
  action: auditActionEnum.optional(),
  actorId: uuidSchema.optional(),
  documentId: uuidSchema.optional(),
});

export function createAuditRouter() {
  const router = Router();

  router.use(requireAuth);

  router.get(
    '/',
    validate({ query: listAuditQuerySchema }),
    listAuditLogsController
  );

  router.get('/verify', requireAdmin, verifyAuditChainController);

  router.get(
    '/documents/:id',
    requireDocumentOwner({ allowAdmin: true }),
    validate({ params: documentIdParamSchema, query: paginationQuerySchema }),
    getDocumentAuditLogsController
  );

  return router;
}
