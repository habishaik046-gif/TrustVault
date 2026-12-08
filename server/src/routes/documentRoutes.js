import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  requireDocumentOwner,
  requireDocumentPermission,
} from '../middleware/documentAuth.js';
import { createUploadMiddleware } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  deleteDocumentController,
  downloadDocumentController,
  getDocumentDetailsController,
  listDocumentsController,
  uploadDocumentController,
  viewDocumentController,
} from '../controllers/documentController.js';
import {
  listDocumentSharesController,
  revokeDocumentShareController,
  shareDocumentController,
} from '../controllers/shareController.js';
import {
  documentIdParamSchema,
  emailSchema,
  permissionSchema,
  uuidSchema,
} from '../utils/validators.js';

const uploadBodySchema = z.object({
  title: z.string().trim().min(1, 'Document title is required').max(255),
  description: z.string().trim().max(2000).optional().default(''),
});

const listDocumentsQuerySchema = z.object({
  scope: z.enum(['all', 'owned', 'shared']).default('all'),
});

const shareBodySchema = z
  .object({
    recipientId: uuidSchema.optional(),
    recipientEmail: emailSchema.optional(),
    permission: permissionSchema,
  })
  .strict()
  .refine((data) => Boolean(data.recipientId || data.recipientEmail), {
    message: 'Either recipientId or recipientEmail is required',
  });

const revokeShareParamsSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
});

export function createDocumentRouter() {
  const router = Router();
  const uploadMiddleware = createUploadMiddleware();

  router.use(requireAuth);

  router.post(
    '/upload',
    uploadMiddleware,
    validate({ body: uploadBodySchema }),
    uploadDocumentController
  );

  router.get(
    '/',
    validate({ query: listDocumentsQuerySchema }),
    listDocumentsController
  );

  router.get(
    '/:id',
    requireDocumentPermission('view'),
    getDocumentDetailsController
  );

  router.get(
    '/:id/view',
    requireDocumentPermission('view'),
    viewDocumentController
  );

  router.get(
    '/:id/download',
    requireDocumentPermission('download'),
    downloadDocumentController
  );

  router.post(
    '/:id/share',
    validate({ params: documentIdParamSchema, body: shareBodySchema }),
    requireDocumentOwner({ allowAdmin: true }),
    shareDocumentController
  );

  router.get(
    '/:id/shares',
    validate({ params: documentIdParamSchema }),
    requireDocumentOwner({ allowAdmin: true }),
    listDocumentSharesController
  );

  router.delete(
    '/:id/share/:userId',
    validate({ params: revokeShareParamsSchema }),
    requireDocumentOwner({ allowAdmin: true }),
    revokeDocumentShareController
  );

  router.delete(
    '/:id',
    requireDocumentOwner({ allowAdmin: true }),
    deleteDocumentController
  );

  return router;
}
