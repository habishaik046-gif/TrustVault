import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import session from 'express-session';
import { setEnvForTesting } from '../src/config/env.js';
import { setPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import {
  resetStorageAdapter,
  setStorageAdapter,
} from '../src/services/storageService.js';
import { sanitizeFilename } from '../src/middleware/upload.js';
import { sanitizeDocumentForClient } from '../src/services/documentService.js';

const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '5003',
  CLIENT_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://postgres:test@localhost:5432/trustvault_test',
  DB_SSL: 'false',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SESSION_COOKIE_NAME: 'trustvault.unit.sid',
  SESSION_MAX_AGE_MS: '3600000',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  SUPABASE_STORAGE_BUCKET: 'trustvault-documents',
  MAX_FILE_SIZE_BYTES: '10485760',
  BCRYPT_ROUNDS: '10',
};

describe('Phase 3 Route Validation, Upload & Storage Hardening Unit Tests', () => {
  let app;
  const mockPool = {
    query: vi.fn(async () => ({ rows: [{ '?column?': 1 }] })),
    connect: vi.fn(async () => ({
      query: vi.fn(async () => ({ rows: [] })),
      release: vi.fn(),
    })),
  };

  beforeEach(() => {
    resetStorageAdapter();
    const env = setEnvForTesting(TEST_ENV);
    setPool(mockPool);
    app = createApp({
      pool: mockPool,
      env,
      sessionMiddleware: session({
        name: env.SESSION_COOKIE_NAME,
        secret: env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
        cookie: { httpOnly: true, sameSite: 'lax', secure: false },
      }),
      apiLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });
  });

  it('sanitizes filenames against path traversal and null bytes', () => {
    expect(sanitizeFilename('../../etc/passwd\0.pdf')).toBe('passwd.pdf');
    expect(sanitizeFilename('my report (final).pdf')).toBe('my_report_final_.pdf');
  });

  it('strips storage_path and storage_bucket from serialized documents', () => {
    const clean = sanitizeDocumentForClient({
      id: '11111111-1111-4111-8111-111111111111',
      owner_id: '22222222-2222-4222-8222-222222222222',
      title: 'Budget',
      description: '2026',
      original_filename: 'budget.pdf',
      mime_type: 'application/pdf',
      size_bytes: '2048',
      storage_bucket: 'trustvault-documents',
      storage_path: 'secret/path/budget.pdf',
      sha256_checksum: 'a'.repeat(64),
      is_private: true,
      created_at: new Date(),
      updated_at: new Date(),
    });

    expect(clean.storagePath).toBeUndefined();
    expect(clean.storage_path).toBeUndefined();
    expect(clean.storageBucket).toBeUndefined();
    expect(clean.storage_bucket).toBeUndefined();
    expect(clean.sizeBytes).toBe(2048);
  });

  it('rejects role field in signup payload (blocks privilege escalation via mass assignment)', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/csrf-token').expect(200);
    const res = await agent
      .post('/api/auth/signup')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({
        email: 'attacker@test.com',
        fullName: 'Attacker',
        password: 'StrongPassword!123',
        role: 'admin',
      })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects unauthenticated access across all protected Phase 3 endpoints', async () => {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/csrf-token').expect(200);
    const csrf = csrfRes.body.csrfToken;

    await agent.get('/api/auth/me').expect(401);
    await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf).expect(401);
    await agent.get('/api/documents').expect(401);
    await agent.post('/api/documents/upload').set('X-CSRF-Token', csrf).expect(401);
    await agent.get('/api/audit').expect(401);
    await agent.get('/api/audit/verify').expect(401);
    await agent.get('/api/admin/stats').expect(401);
  });

  it('allows setting and resetting custom storage adapter cleanly', async () => {
    const uploadSpy = vi.fn(async () => {});
    setStorageAdapter({
      upload: uploadSpy,
      download: vi.fn(),
      remove: vi.fn(),
    });
    const { uploadPrivateObject } = await import('../src/services/storageService.js');
    await uploadPrivateObject({
      storagePath: 'owner/doc/file.pdf',
      buffer: Buffer.from('abc'),
      mimeType: 'application/pdf',
    });
    expect(uploadSpy).toHaveBeenCalledTimes(1);
    resetStorageAdapter();
  });
});
