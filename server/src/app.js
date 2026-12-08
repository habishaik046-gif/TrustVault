import express from 'express';
import cors from 'cors';
import { getEnv } from './config/env.js';
import { getPool } from './config/db.js';
import { createSessionMiddleware } from './config/session.js';
import { createSecurityHeadersMiddleware } from './middleware/securityHeaders.js';
import { createApiLimiter, createAuthLimiter } from './middleware/rateLimiters.js';
import { csrfProtection, csrfTokenHandler } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createDocumentRouter } from './routes/documentRoutes.js';
import { createAuditRouter } from './routes/auditRoutes.js';
import { createAdminRouter } from './routes/adminRoutes.js';

export function createApp({
  pool = null,
  env = null,
  sessionMiddleware = null,
  apiLimiter = null,
  authLimiter = null,
  registerRoutes = null,
} = {}) {
  const activeEnv = env ?? getEnv();
  const activePool = pool ?? getPool();
  const app = express();

  app.disable('x-powered-by');
  if (activeEnv.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  // 1. Security headers
  app.use(createSecurityHeadersMiddleware());

  // 2. Strict CORS (credentials enabled only for trusted client origin)
  app.use(
    cors({
      origin: activeEnv.CLIENT_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    })
  );

  // 3. Body parsing
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  // 4. PostgreSQL-backed session middleware
  app.use(sessionMiddleware ?? createSessionMiddleware(activePool, activeEnv));

  // 5. Rate limiters
  const resolvedApiLimiter = apiLimiter ?? createApiLimiter();
  const resolvedAuthLimiter = authLimiter ?? createAuthLimiter();
  app.use('/api', resolvedApiLimiter);
  app.use('/api/auth', resolvedAuthLimiter);

  // 6. Health & CSRF token issuance endpoints
  app.get('/api/health', async (req, res, next) => {
    try {
      await activePool.query('SELECT 1');
      return res.json({ status: 'ok', database: 'connected' });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/api/csrf-token', csrfTokenHandler);

  // 7. CSRF enforcement on all subsequent state-changing requests
  app.use('/api', csrfProtection);

  // 8. Core TrustVault API routers
  app.use('/api/auth', createAuthRouter());
  app.use('/api/documents', createDocumentRouter());
  app.use('/api/audit', createAuditRouter());
  app.use('/api/admin', createAdminRouter());

  // Optional hook for additional test routes
  if (typeof registerRoutes === 'function') {
    registerRoutes(app);
  }

  // 8. 404 & centralized error handling
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
