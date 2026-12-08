import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import session from 'express-session';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { setEnvForTesting } from '../src/config/env.js';
import { setPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { createAuthLimiter } from '../src/middleware/rateLimiters.js';
import { redactSecrets } from '../src/middleware/errorHandler.js';
import {
  createUploadMiddleware,
  sanitizeFilename,
  verifyFileSignature,
} from '../src/middleware/upload.js';
import {
  resetStorageAdapter,
  setStorageAdapter,
} from '../src/services/storageService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '../../client');

const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '5004',
  CLIENT_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://postgres:secretpass@localhost:5432/trustvault_test',
  DB_SSL: 'false',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SESSION_COOKIE_NAME: 'trustvault.adv.sid',
  SESSION_MAX_AGE_MS: '3600000',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role_payload.signature_here',
  SUPABASE_STORAGE_BUCKET: 'trustvault-documents',
  MAX_FILE_SIZE_BYTES: '10485760',
  BCRYPT_ROUNDS: '10',
};

describe('Phase 5 Additional Security Controls Verification', () => {
  let env;

  beforeEach(() => {
    resetStorageAdapter();
    env = setEnvForTesting(TEST_ENV);
  });

  it('prevents session fixation by regenerating session ID upon login', async () => {
    const bcrypt = (await import('bcrypt')).default;
    const passwordHash = await bcrypt.hash('StrongPassword!123', 10);
    const userId = '11111111-1111-4111-8111-111111111111';

    const pool = {
      query: async (sql) => {
        if (sql.includes('FROM users')) {
          return {
            rows: [
              {
                id: userId,
                email: 'alice@test.com',
                full_name: 'Alice',
                password_hash: passwordHash,
                role: 'user',
                is_active: true,
                created_at: new Date(),
              },
            ],
          };
        }
        return { rows: [] };
      },
      connect: async () => ({
        query: async (sql) => {
          if (sql.includes('SELECT curr_hash')) return { rows: [] };
          if (sql.includes('INSERT INTO audit_logs')) return { rows: [{ id: 1 }] };
          return { rows: [] };
        },
        release: () => {},
      }),
    };
    setPool(pool);

    const app = createApp({
      pool,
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

    const agent = request.agent(app);
    const preLoginCsrf = await agent.get('/api/csrf-token').expect(200);
    const preLoginCookie = preLoginCsrf.headers['set-cookie']?.[0];
    expect(preLoginCookie).toBeTruthy();

    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', preLoginCsrf.body.csrfToken)
      .send({ email: 'alice@test.com', password: 'StrongPassword!123' })
      .expect(200);

    const postLoginCookie = loginRes.headers['set-cookie']?.[0];
    expect(postLoginCookie).toBeTruthy();
    expect(postLoginCookie).not.toBe(preLoginCookie);
    expect(loginRes.body.csrfToken).not.toBe(preLoginCsrf.body.csrfToken);
  });

  it('blocks MIME-type spoofing, malicious HTML/SVG/PE uploads, and path traversal', async () => {
    // Direct signature checks
    expect(
      verifyFileSignature(Buffer.from('MZ\x90\x00executable'), 'application/pdf', 'evil.pdf').valid
    ).toBe(false);
    expect(
      verifyFileSignature(Buffer.from('<script>alert(1)</script>'), 'application/pdf', 'xss.pdf').valid
    ).toBe(false);
    expect(
      verifyFileSignature(Buffer.from('%PDF-1.4 valid'), 'application/pdf', 'payload.exe').valid
    ).toBe(false);
    expect(
      verifyFileSignature(Buffer.from('MZ\x90\x00'), 'text/plain', 'run.txt').valid
    ).toBe(false);
    expect(
      verifyFileSignature(Buffer.from('%PDF-1.7 valid'), 'application/pdf', 'report.pdf').valid
    ).toBe(true);

    // Path traversal sanitization
    expect(sanitizeFilename('..\\..\\Windows\\System32\\cmd.exe')).toBe('cmd.exe');

    // HTTP upload middleware rejection test
    const uploadApp = express();
    uploadApp.use((req, _res, next) => {
      req.actor = { id: '11111111-1111-4111-8111-111111111111', email: 'a@b.com', role: 'user' };
      next();
    });
    uploadApp.post('/upload', createUploadMiddleware(), (_req, res) => res.json({ ok: true }));
    uploadApp.use((err, _req, res, _next) => {
      res.status(err.statusCode || 500).json({ error: { code: err.code, message: err.message } });
    });

    // Reject HTML file even with text/html
    await request(uploadApp)
      .post('/upload')
      .attach('file', Buffer.from('<html><script>alert(1)</script></html>'), {
        filename: 'xss.html',
        contentType: 'text/html',
      })
      .expect(400);

    // Reject SVG XSS
    await request(uploadApp)
      .post('/upload')
      .attach('file', Buffer.from('<svg onload="alert(1)"></svg>'), {
        filename: 'xss.svg',
        contentType: 'image/svg+xml',
      })
      .expect(400);

    // Reject spoofed MIME: HTML masquerading as application/pdf
    const spoofRes = await request(uploadApp)
      .post('/upload')
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);
    expect(spoofRes.body.error.code).toBe('MIME_SPOOFING_DETECTED');
  });

  it('rejects SQL injection payloads in UUID and email parameters', async () => {
    const pool = { query: async () => ({ rows: [{ '?column?': 1 }] }) };
    setPool(pool);
    const app = createApp({
      pool,
      env,
      sessionMiddleware: session({
        name: env.SESSION_COOKIE_NAME,
        secret: env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
      }),
      apiLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });

    const agent = request.agent(app);
    const csrf = (await agent.get('/api/csrf-token')).body.csrfToken;

    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: "' OR 1=1 --", password: 'password123' })
      .expect(400);
  });

  it('enforces rate limiting with HTTP 429 on repeated auth requests', async () => {
    const pool = { query: async () => ({ rows: [{ '?column?': 1 }] }) };
    setPool(pool);
    const app = createApp({
      pool,
      env,
      sessionMiddleware: session({
        name: env.SESSION_COOKIE_NAME,
        secret: env.SESSION_SECRET,
        resave: false,
        saveUninitialized: false,
      }),
      apiLimiter: (_req, _res, next) => next(),
      authLimiter: createAuthLimiter({ max: 2, windowMs: 60_000 }),
    });

    const agent = request.agent(app);
    const csrf = (await agent.get('/api/csrf-token')).body.csrfToken;

    await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({}).expect(400);
    await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({}).expect(400);
    const blocked = await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({}).expect(429);
    expect(blocked.body.error.code).toBe('AUTH_RATE_LIMITED');
  });

  it('redacts sensitive secrets from error logs', () => {
    const raw =
      'Connection failed to postgresql://postgres:supersecret@db.abc.supabase.co:5432/postgres with Bearer secret123 and eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload12345.sig1234567890';
    const redacted = redactSecrets(raw);
    expect(redacted).not.toContain('supersecret');
    expect(redacted).not.toContain('secret123');
    expect(redacted).not.toContain('payload12345');
    expect(redacted).toContain('[REDACTED_DB_URL]');
    expect(redacted).toContain('Bearer [REDACTED]');
    expect(redacted).toContain('[REDACTED_JWT]');
  });

  it('never exposes Supabase credentials or storage URLs in client source or built bundle', async () => {
    const forbiddenPatterns = [
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_URL',
      'DATABASE_URL',
      'SESSION_SECRET',
      'supabase.co/storage',
      'getPublicUrl',
      'createSignedUrl',
    ];

    async function walkFiles(dir) {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      const files = [];
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...(await walkFiles(full)));
        } else if (/\.(js|jsx|ts|tsx|css|html|env|example)$/i.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    }

    const srcFiles = await walkFiles(path.join(CLIENT_DIR, 'src'));
    const envExample = path.join(CLIENT_DIR, '.env.example');
    const allFiles = [...srcFiles, envExample];

    const distAssetsDir = path.join(CLIENT_DIR, 'dist', 'assets');
    try {
      allFiles.push(...(await walkFiles(distAssetsDir)));
    } catch {
      // dist optional if not built yet
    }

    for (const filePath of allFiles) {
      const content = await fs.readFile(filePath, 'utf8');
      for (const pattern of forbiddenPatterns) {
        expect(content, `Forbidden pattern "${pattern}" found in ${filePath}`).not.toContain(
          pattern
        );
      }
    }
  });

  it('configures secure cross-site session cookies in production and lax cookies in dev', async () => {
    const { getSessionCookieOptions } = await import('../src/config/session.js');

    const devOpts = getSessionCookieOptions(
      setEnvForTesting({ ...TEST_ENV, NODE_ENV: 'development' })
    );
    expect(devOpts.httpOnly).toBe(true);
    expect(devOpts.sameSite).toBe('lax');
    expect(devOpts.secure).toBe(false);

    const prodOpts = getSessionCookieOptions(
      setEnvForTesting({ ...TEST_ENV, NODE_ENV: 'production' })
    );
    expect(prodOpts.httpOnly).toBe(true);
    expect(prodOpts.sameSite).toBe('none');
    expect(prodOpts.secure).toBe(true);
  });
});
