import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import session from 'express-session';
import { setEnvForTesting } from '../src/config/env.js';
import { setPool } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { withTransaction } from '../src/db/transaction.js';
import { requireAuth } from '../src/middleware/auth.js';
import { requireAdmin } from '../src/middleware/authorizeAdmin.js';
import {
  requireDocumentOwner,
  requireDocumentPermission,
} from '../src/middleware/documentAuth.js';
import { recordAuditEvent, verifyAuditChain } from '../src/services/auditService.js';
import { GENESIS_AUDIT_HASH, computeAuditHash } from '../src/utils/crypto.js';

const TEST_ENV = {
  NODE_ENV: 'test',
  PORT: '5001',
  CLIENT_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://postgres:test@localhost:5432/trustvault_test',
  DB_SSL: 'false',
  SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  SESSION_COOKIE_NAME: 'trustvault.test.sid',
  SESSION_MAX_AGE_MS: '3600000',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
  SUPABASE_STORAGE_BUCKET: 'trustvault-documents',
  MAX_FILE_SIZE_BYTES: '10485760',
  BCRYPT_ROUNDS: '10',
};

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const VIEWER_ID = '22222222-2222-4222-8222-222222222222';
const DOWNLOADER_ID = '33333333-3333-4333-8333-333333333333';
const OUTSIDER_ID = '44444444-4444-4444-8444-444444444444';
const ADMIN_ID = '55555555-5555-4555-8555-555555555555';
const DOC_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function createInMemoryStatePool() {
  const users = new Map([
    [OWNER_ID, { id: OWNER_ID, email: 'owner@test.com', full_name: 'Owner', role: 'user', is_active: true }],
    [VIEWER_ID, { id: VIEWER_ID, email: 'viewer@test.com', full_name: 'Viewer', role: 'user', is_active: true }],
    [DOWNLOADER_ID, { id: DOWNLOADER_ID, email: 'dl@test.com', full_name: 'Downloader', role: 'user', is_active: true }],
    [OUTSIDER_ID, { id: OUTSIDER_ID, email: 'outsider@test.com', full_name: 'Outsider', role: 'user', is_active: true }],
    [ADMIN_ID, { id: ADMIN_ID, email: 'admin@test.com', full_name: 'Admin', role: 'admin', is_active: true }],
  ]);

  const documents = new Map([
    [
      DOC_ID,
      {
        id: DOC_ID,
        owner_id: OWNER_ID,
        title: 'Secret Plan',
        description: 'Confidential',
        original_filename: 'plan.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1024,
        storage_bucket: 'trustvault-documents',
        storage_path: `${OWNER_ID}/${DOC_ID}.pdf`,
        sha256_checksum: 'a'.repeat(64),
        is_private: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ],
  ]);

  const permissions = new Map([
    [`${DOC_ID}:${VIEWER_ID}`, { document_id: DOC_ID, user_id: VIEWER_ID, permission: 'view' }],
    [`${DOC_ID}:${DOWNLOADER_ID}`, { document_id: DOC_ID, user_id: DOWNLOADER_ID, permission: 'download' }],
  ]);

  const auditLogs = [];

  const queryHandler = async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized === 'SELECT 1' || normalized.startsWith('SELECT pg_advisory_xact_lock')) {
      return { rows: [{ ok: 1 }] };
    }
    if (normalized.includes('FROM users WHERE id = $1')) {
      const user = users.get(params[0]);
      return { rows: user ? [user] : [] };
    }
    if (normalized.includes('FROM documents WHERE id = $1')) {
      const doc = documents.get(params[0]);
      return { rows: doc ? [doc] : [] };
    }
    if (normalized.includes('FROM document_permissions WHERE document_id = $1 AND user_id = $2')) {
      const perm = permissions.get(`${params[0]}:${params[1]}`);
      return { rows: perm ? [{ permission: perm.permission }] : [] };
    }
    if (normalized.startsWith('SELECT curr_hash FROM audit_logs ORDER BY id DESC LIMIT 1')) {
      const last = auditLogs[auditLogs.length - 1];
      return { rows: last ? [{ curr_hash: last.curr_hash }] : [] };
    }
    if (normalized.startsWith('INSERT INTO audit_logs')) {
      const row = {
        id: auditLogs.length + 1,
        event_uuid: `00000000-0000-4000-8000-${String(auditLogs.length + 1).padStart(12, '0')}`,
        actor_id: params[0],
        actor_email: params[1],
        action: params[2],
        document_id: params[3],
        target_user_id: params[4],
        metadata: JSON.parse(params[5]),
        created_at: new Date(params[6]),
        prev_hash: params[7],
        curr_hash: params[8],
      };
      auditLogs.push(row);
      return { rows: [row] };
    }
    if (normalized.includes('FROM audit_logs ORDER BY id ASC')) {
      return { rows: [...auditLogs] };
    }

    throw new Error(`Unexpected test query: ${normalized}`);
  };

  return {
    users,
    documents,
    permissions,
    auditLogs,
    pool: {
      query: queryHandler,
      connect: async () => ({
        query: queryHandler,
        release: () => {},
      }),
    },
  };
}

function buildTestApp(statePool) {
  const env = setEnvForTesting(TEST_ENV);
  setPool(statePool.pool);

  // Use express-session default MemoryStore ONLY inside isolated HTTP middleware tests
  const testSessionMiddleware = session({
    name: env.SESSION_COOKIE_NAME,
    secret: env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: false },
  });

  return createApp({
    pool: statePool.pool,
    env,
    sessionMiddleware: testSessionMiddleware,
    apiLimiter: (_req, _res, next) => next(),
    authLimiter: (_req, _res, next) => next(),
    registerRoutes: (app) => {
      // Test-only login helper to populate server-side session
      app.post('/api/test/session', (req, res) => {
        req.session.userId = req.body.userId;
        req.session.save(() => res.json({ ok: true }));
      });

      app.get('/api/test/protected', requireAuth, (req, res) => {
        res.json({ actor: req.actor });
      });

      app.get('/api/test/admin', requireAuth, requireAdmin, (req, res) => {
        res.json({ admin: req.actor.id });
      });

      app.delete(
        '/api/test/documents/:id',
        requireAuth,
        requireDocumentOwner(),
        (req, res) => {
          res.json({ deleted: req.document.id });
        }
      );

      app.get(
        '/api/test/documents/:id/view',
        requireAuth,
        requireDocumentPermission('view'),
        (req, res) => {
          res.json({ access: req.documentAccess });
        }
      );

      app.get(
        '/api/test/documents/:id/download',
        requireAuth,
        requireDocumentPermission('download'),
        (req, res) => {
          res.json({ access: req.documentAccess });
        }
      );
    },
  });
}

async function loginAgentAs(app, userId) {
  const agent = request.agent(app);
  const csrfRes = await agent.get('/api/csrf-token');
  const csrfToken = csrfRes.body.csrfToken;
  await agent
    .post('/api/test/session')
    .set('X-CSRF-Token', csrfToken)
    .send({ userId })
    .expect(200);
  return { agent, csrfToken };
}

describe('Phase 2 Security Middleware & Transaction Unit Tests', () => {
  let statePool;
  let app;

  beforeEach(() => {
    statePool = createInMemoryStatePool();
    app = buildTestApp(statePool);
  });

  it('sets strict security headers and disables x-powered-by', async () => {
    const res = await request(app).get('/api/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
  });

  it('rejects state-changing requests missing CSRF token', async () => {
    const res = await request(app)
      .post('/api/test/session')
      .send({ userId: OWNER_ID })
      .expect(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('rejects unauthorized access even if spoofed userId is passed in body or query', async () => {
    const res = await request(app)
      .get(`/api/test/protected?userId=${OWNER_ID}`)
      .set('x-user-id', OWNER_ID)
      .expect(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });

  it('rejects deactivated users even with an existing session', async () => {
    const { agent } = await loginAgentAs(app, OWNER_ID);
    statePool.users.get(OWNER_ID).is_active = false;
    const res = await agent.get('/api/test/protected').expect(401);
    expect(res.body.error.code).toBe('INVALID_SESSION');
  });

  it('enforces admin role authorization', async () => {
    const { agent: userAgent } = await loginAgentAs(app, OWNER_ID);
    const forbidden = await userAgent.get('/api/test/admin').expect(403);
    expect(forbidden.body.error.code).toBe('ADMIN_REQUIRED');

    const { agent: adminAgent } = await loginAgentAs(app, ADMIN_ID);
    const ok = await adminAgent.get('/api/test/admin').expect(200);
    expect(ok.body.admin).toBe(ADMIN_ID);
  });

  it('enforces owner verification and rejects non-owners and invalid UUIDs', async () => {
    const { agent: outsiderAgent, csrfToken: outsiderCsrf } = await loginAgentAs(app, OUTSIDER_ID);
    await outsiderAgent
      .delete(`/api/test/documents/${DOC_ID}`)
      .set('X-CSRF-Token', outsiderCsrf)
      .expect(403);

    await outsiderAgent
      .delete('/api/test/documents/not-a-uuid')
      .set('X-CSRF-Token', outsiderCsrf)
      .expect(400);

    const { agent: ownerAgent, csrfToken: ownerCsrf } = await loginAgentAs(app, OWNER_ID);
    const res = await ownerAgent
      .delete(`/api/test/documents/${DOC_ID}`)
      .set('X-CSRF-Token', ownerCsrf)
      .expect(200);
    expect(res.body.deleted).toBe(DOC_ID);
  });

  it('rejects download for view-only users and immediately blocks revoked users', async () => {
    const { agent: viewerAgent } = await loginAgentAs(app, VIEWER_ID);
    await viewerAgent.get(`/api/test/documents/${DOC_ID}/view`).expect(200);

    const downloadDenied = await viewerAgent
      .get(`/api/test/documents/${DOC_ID}/download`)
      .expect(403);
    expect(downloadDenied.body.error.code).toBe('DOWNLOAD_NOT_PERMITTED');

    // Immediate revocation in DB blocks next view request without caching
    statePool.permissions.delete(`${DOC_ID}:${VIEWER_ID}`);
    const afterRevoke = await viewerAgent
      .get(`/api/test/documents/${DOC_ID}/view`)
      .expect(403);
    expect(afterRevoke.body.error.code).toBe('DOCUMENT_ACCESS_DENIED');

    // Download-granted user can both view and download
    const { agent: dlAgent } = await loginAgentAs(app, DOWNLOADER_ID);
    await dlAgent.get(`/api/test/documents/${DOC_ID}/view`).expect(200);
    await dlAgent.get(`/api/test/documents/${DOC_ID}/download`).expect(200);
  });

  it('rolls back database transactions when work throws and commits on success', async () => {
    const queries = [];
    const release = vi.fn();
    const fakePool = {
      connect: async () => ({
        query: async (sql) => {
          queries.push(sql);
          return { rows: [] };
        },
        release,
      }),
    };

    await expect(
      withTransaction(async (client) => {
        await client.query('INSERT INTO documents ...');
        throw new Error('Simulated storage failure');
      }, fakePool)
    ).rejects.toThrow('Simulated storage failure');

    expect(queries).toEqual(['BEGIN', 'INSERT INTO documents ...', 'ROLLBACK']);
    expect(release).toHaveBeenCalledTimes(1);

    queries.length = 0;
    await withTransaction(async (client) => {
      await client.query('INSERT INTO documents ...');
    }, fakePool);
    expect(queries).toEqual(['BEGIN', 'INSERT INTO documents ...', 'COMMIT']);
  });

  it('builds a valid SHA-256 audit hash chain, supports nullable documentId for login, and detects tampering', async () => {
    const client = await statePool.pool.connect();

    const loginEntry = await recordAuditEvent(client, {
      actorId: OWNER_ID,
      actorEmail: 'owner@test.com',
      action: 'login',
      documentId: null,
      metadata: { ip: '127.0.0.1' },
    });
    expect(loginEntry.prev_hash).toBe(GENESIS_AUDIT_HASH);
    expect(loginEntry.document_id).toBeNull();

    const uploadEntry = await recordAuditEvent(client, {
      actorId: OWNER_ID,
      actorEmail: 'owner@test.com',
      action: 'upload',
      documentId: DOC_ID,
      metadata: { filename: 'plan.pdf' },
    });
    expect(uploadEntry.prev_hash).toBe(loginEntry.curr_hash);
    expect(statePool.auditLogs).toHaveLength(2);

    // Document-scoped actions without documentId must fail
    await expect(
      recordAuditEvent(client, {
        actorId: OWNER_ID,
        actorEmail: 'owner@test.com',
        action: 'download',
        documentId: null,
      })
    ).rejects.toThrow('documentId is required');

    const validReport = await verifyAuditChain(statePool.pool);
    expect(validReport).toEqual({
      valid: true,
      totalEntries: 2,
      brokenAtId: null,
      reason: null,
    });

    // Tamper with a stored record and confirm verifyAuditChain detects it
    statePool.auditLogs[0].action = 'delete';
    const tamperedReport = await verifyAuditChain(statePool.pool);
    expect(tamperedReport.valid).toBe(false);
    expect(tamperedReport.brokenAtId).toBe(1);

    // Verify computeAuditHash determinism
    expect(
      computeAuditHash({
        prevHash: GENESIS_AUDIT_HASH,
        actorId: OWNER_ID,
        actorEmail: 'owner@test.com',
        action: 'login',
        documentId: null,
        targetUserId: null,
        metadata: { a: 1, b: 2 },
        timestampIso: '2026-12-07T00:00:00.000Z',
      })
    ).toBe(
      computeAuditHash({
        prevHash: GENESIS_AUDIT_HASH,
        actorId: OWNER_ID,
        actorEmail: 'owner@test.com',
        action: 'login',
        documentId: null,
        targetUserId: null,
        metadata: { b: 2, a: 1 },
        timestampIso: '2026-12-07T00:00:00.000Z',
      })
    );
  });
});
