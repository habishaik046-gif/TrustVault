import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  loginController,
  logoutController,
  meController,
  signupController,
} from '../controllers/authController.js';
import { emailSchema, passwordSchema } from '../utils/validators.js';

const signupBodySchema = z
  .object({
    email: emailSchema,
    fullName: z.string().trim().min(2, 'Full name is required').max(150),
    password: passwordSchema,
  })
  .strict();

const loginBodySchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export function createAuthRouter() {
  const router = Router();

  router.post(
    '/signup',
    validate({ body: signupBodySchema }),
    signupController
  );

  router.post(
    '/login',
    validate({ body: loginBodySchema }),
    loginController
  );

  router.post('/logout', requireAuth, logoutController);
  router.get('/me', requireAuth, meController);

  return router;
}
