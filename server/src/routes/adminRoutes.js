import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/authorizeAdmin.js';
import { validate } from '../middleware/validate.js';
import {
  adminAuditController,
  adminDocumentsController,
  adminStatsController,
  adminUsersController,
} from '../controllers/adminController.js';
import { paginationQuerySchema, uuidSchema } from '../utils/validators.js';

const adminAuditQuerySchema = paginationQuerySchema.extend({
  action: z
    .enum([
      'register',
      'login',
      'logout',
      'upload',
      'view',
      'download',
      'share',
      'revoke',
      'delete',
    ])
    .optional(),
  actorId: uuidSchema.optional(),
  documentId: uuidSchema.optional(),
});

export function createAdminRouter() {
  const router = Router();

  router.use(requireAuth, requireAdmin);

  router.get('/stats', adminStatsController);
  router.get('/users', validate({ query: paginationQuerySchema }), adminUsersController);
  router.get('/documents', validate({ query: paginationQuerySchema }), adminDocumentsController);
  router.get('/audit', validate({ query: adminAuditQuerySchema }), adminAuditController);

  return router;
}
