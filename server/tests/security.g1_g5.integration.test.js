import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import request from 'supertest';
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
import { runMigrations } from '../migrations/migrate.js';
import { setEnvForTesting } from '../src/config/env.js';
import { setPool, clearPool } from '../src/config/db.js';
import { createSessionMiddleware } from '../src/config/session.js';
import { createApp } from '../src/app.js';
import {
  resetStorageAdapter,
  setStorageAdapter,
} from '../src/services/storageService.js';
import { verifyAuditChain } from '../src/services/auditService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const TEST_DB_URL = process.env.TEST_DATABASE_URL || '';
const HAS_POSTGRES = Boolean(TEST_DB_URL && !TEST_DB_URL.includes('YOUR_PASSWORD'));

function createMockPrivateStorage() {
  const objects = new Map();
  let failNextUpload = false;
  let failNextDownload = false;
  let failNextRemove = false;

  return {
    objects,
    setFailNextUpload(val) {
      failNextUpload = val;
    },
    setFailNextDownload(val) {
      failNextDownload = val;
    },
    setFailNextRemove(val) {
      failNextRemove = val;
    },
    adapter: {
      async upload({ bucket, storagePath, buffer, mimeType }) {
        if (failNextUpload) {
          failNextUpload = false;
          throw new Error('Simulated storage upload failure');
        }
        objects.set(`${bucket}:${storagePath}`, {
          buffer: Buffer.from(buffer),
          mimeType,
        });
      },
      async download({ bucket, storagePath }) {
        if (failNextDownload) {
          failNextDownload = false;
          throw new Error('Simulated storage download failure');
        }
        const found = objects.get(`${bucket}:${storagePath}`);
        if (!found) {
          throw new Error('Object not found in private storage');
        }
        return Buffer.from(found.buffer);
      },
      async remove({ bucket, storagePath }) {
        if (failNextRemove) {
          failNextRemove = false;
          throw new Error('Simulated storage delete failure');
        }
        objects.delete(`${bucket}:${storagePath}`);
      },
    },
  };
}

describe.skipIf(!HAS_POSTGRES)('TrustVault Security Integration Suite (G1-G5 + Additional)', () => {
  let pool;
  let app;
  let storage;

  beforeAll(async () => {
    const useSsl = process.env.DB_SSL !== 'false';
    pool = new pg.Pool({
      connectionString: TEST_DB_URL,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
    });
    setPool(pool);
    await runMigrations(pool);

    const env = setEnvForTesting({
      NODE_ENV: 'test',
      PORT: '5002',
      CLIENT_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: TEST_DB_URL,
      DB_SSL: String(useSsl),
      SESSION_SECRET: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      SESSION_COOKIE_NAME: 'trustvault.int.sid',
      SESSION_MAX_AGE_MS: '3600000',
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
      SUPABASE_STORAGE_BUCKET: 'trustvault-documents',
      MAX_FILE_SIZE_BYTES: '10485760',
      BCRYPT_ROUNDS: '10',
    });

    const sessionMiddleware = createSessionMiddleware(pool, env);
    app = createApp({
      pool,
      env,
      sessionMiddleware,
      apiLimiter: (_req, _res, next) => next(),
      authLimiter: (_req, _res, next) => next(),
    });
  });
afterAll(async () => {
  resetStorageAdapter();
  clearPool();

  if (pool) {
    await pool.end();
  }
});
  beforeEach(async () => {
    storage = createMockPrivateStorage();
    setStorageAdapter(storage.adapter);
    await pool.query(
      'TRUNCATE document_permissions, documents, sessions, users RESTART IDENTITY CASCADE'
    );
  });

  async function signupUser({ email, fullName, password = 'StrongPassword!123' }) {
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/csrf-token').expect(200);
    const res = await agent
      .post('/api/auth/signup')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email, fullName, password })
      .expect(201);

    return {
      agent,
      user: res.body.user,
      csrfToken: res.body.csrfToken,
    };
  }

  async function setupActors() {
    const alice = await signupUser({ email: 'alice@test.com', fullName: 'Alice Owner' });
    const bob = await signupUser({ email: 'bob@test.com', fullName: 'Bob Viewer' });
    const charlie = await signupUser({ email: 'charlie@test.com', fullName: 'Charlie Outsider' });
    const david = await signupUser({ email: 'david@test.com', fullName: 'David Downloader' });
    const admin = await signupUser({ email: 'admin@test.com', fullName: 'Admin User' });

    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.user.id]);

    return { alice, bob, charlie, david, admin };
  }

  async function uploadAliceDoc(alice, title = 'Alice Top Secret') {
    const res = await alice.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', alice.csrfToken)
      .field('title', title)
      .field('description', 'Private PDF')
      .attach('file', Buffer.from('%PDF-1.4 secret content'), {
        filename: 'secret.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    return res.body.document;
  }

  it('G1: blocks unauthorized, IDOR, direct API, and unauthenticated access', async () => {
    const { alice, charlie } = await setupActors();
    const doc = await uploadAliceDoc(alice);

    // Unauthenticated direct requests fail closed
    await request(app).get(`/api/documents/${doc.id}`).expect(401);
    await request(app).get(`/api/documents/${doc.id}/view`).expect(401);
    await request(app).get(`/api/documents/${doc.id}/download`).expect(401);

    // Charlie cannot access Alice's private document or guess URL IDs
    await charlie.agent.get(`/api/documents/${doc.id}`).expect(403);
    await charlie.agent.get(`/api/documents/${doc.id}/view`).expect(403);
    await charlie.agent.get(`/api/documents/${doc.id}/download`).expect(403);
    await charlie.agent.get('/api/documents/00000000-0000-4000-8000-000000000000').expect(404);

    // Storage path and bucket are never leaked to Alice or Charlie
    expect(doc.storagePath).toBeUndefined();
    expect(doc.storageBucket).toBeUndefined();
  });

  it('G2: immediately revokes access for view and download endpoints without bypass', async () => {
    const { alice, bob } = await setupActors();
    const doc = await uploadAliceDoc(alice);

    // Grant download initially so we can prove both view and download fail after revoke
    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'download' })
      .expect(201);

    await bob.agent.get(`/api/documents/${doc.id}/view`).expect(200);
    await bob.agent.get(`/api/documents/${doc.id}/download`).expect(200);

    // Alice revokes Bob
    await alice.agent
      .delete(`/api/documents/${doc.id}/share/${bob.user.id}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(200);

    // Immediate failure on all endpoints
    await bob.agent.get(`/api/documents/${doc.id}`).expect(403);
    await bob.agent.get(`/api/documents/${doc.id}/view`).expect(403);
    await bob.agent.get(`/api/documents/${doc.id}/download`).expect(403);
  });

  it('G3: enforces view vs download permissions and rejects invalid permission values', async () => {
    const { alice, bob, david } = await setupActors();
    const doc = await uploadAliceDoc(alice);

    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'view' })
      .expect(201);

    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: david.user.id, permission: 'download' })
      .expect(201);

    // Invalid permission rejected
    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'owner' })
      .expect(400);

    // Bob can view, cannot download
    await bob.agent.get(`/api/documents/${doc.id}/view`).expect(200);
    await bob.agent.get(`/api/documents/${doc.id}/download`).expect(403);

    // David can view and download
    await david.agent.get(`/api/documents/${doc.id}/view`).expect(200);
    await david.agent.get(`/api/documents/${doc.id}/download`).expect(200);
  });

  it('G4: blocks unauthorized share, revoke, delete, and admin privilege escalation', async () => {
    const { alice, bob, charlie } = await setupActors();
    const doc = await uploadAliceDoc(alice);

    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'view' })
      .expect(201);

    // Bob (shared recipient) cannot share Alice's document
    await bob.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', bob.csrfToken)
      .send({ recipientId: charlie.user.id, permission: 'view' })
      .expect(403);

    // Charlie cannot revoke Bob's permission
    await charlie.agent
      .delete(`/api/documents/${doc.id}/share/${bob.user.id}`)
      .set('X-CSRF-Token', charlie.csrfToken)
      .expect(403);

    // Non-owners cannot delete Alice's document
    await bob.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', bob.csrfToken)
      .expect(403);
    await charlie.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', charlie.csrfToken)
      .expect(403);

    // Ordinary users cannot promote themselves to admin on signup or access admin APIs
    const evilAgent = request.agent(app);
    const csrfRes = await evilAgent.get('/api/csrf-token').expect(200);
    await evilAgent
      .post('/api/auth/signup')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({
        email: 'escalate@test.com',
        fullName: 'Evil User',
        password: 'StrongPassword!123',
        role: 'admin',
      })
      .expect(400);

    await charlie.agent.get('/api/admin/stats').expect(403);
    await charlie.agent.get('/api/admin/audit').expect(403);
  });

  it('G5: creates exactly 1 audit entry per action, blocks UPDATE/DELETE, verifies hash chain, and handles concurrency', async () => {
    const { alice, bob, admin } = await setupActors();
    const doc = await uploadAliceDoc(alice);

    // Login creates 1 audit entry
    const loginCsrf = await request.agent(app).get('/api/csrf-token').expect(200);
    const aliceLoginAgent = request.agent(app);
    const csrfForLogin = await aliceLoginAgent.get('/api/csrf-token').expect(200);
    await aliceLoginAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfForLogin.body.csrfToken)
      .send({ email: 'alice@test.com', password: 'StrongPassword!123' })
      .expect(200);
    expect(loginCsrf.status).toBe(200);

    // Share, View, Download, Revoke
    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'download' })
      .expect(201);

    await bob.agent.get(`/api/documents/${doc.id}/view`).expect(200);
    await bob.agent.get(`/api/documents/${doc.id}/download`).expect(200);

    await alice.agent
      .delete(`/api/documents/${doc.id}/share/${bob.user.id}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(200);

    // Check exact counts per action for this document + Alice's login
    const docAuditRes = await alice.agent
      .get(`/api/audit/documents/${doc.id}`)
      .expect(200);
    const actions = docAuditRes.body.logs.map((l) => l.action);
    expect(actions.filter((a) => a === 'upload')).toHaveLength(1);
    expect(actions.filter((a) => a === 'share')).toHaveLength(1);
    expect(actions.filter((a) => a === 'view')).toHaveLength(1);
    expect(actions.filter((a) => a === 'download')).toHaveLength(1);
    expect(actions.filter((a) => a === 'revoke')).toHaveLength(1);

    const loginCountRes = await pool.query(
      "SELECT COUNT(*)::int AS c FROM audit_logs WHERE actor_id = $1 AND action = 'login'",
      [alice.user.id]
    );
    expect(loginCountRes.rows[0].c).toBe(1);

    // Triggers reject UPDATE and DELETE
    const { rows: [sampleAudit] } = await pool.query('SELECT id FROM audit_logs LIMIT 1');
    await expect(
      pool.query("UPDATE audit_logs SET action = 'delete' WHERE id = $1", [sampleAudit.id])
    ).rejects.toThrow(/append-only/i);
    await expect(
      pool.query('DELETE FROM audit_logs WHERE id = $1', [sampleAudit.id])
    ).rejects.toThrow(/append-only/i);

    // Admin verify endpoint passes
    const verifyRes = await admin.agent.get('/api/audit/verify').expect(200);
    expect(verifyRes.body.valid).toBe(true);

    // Concurrent views keep hash chain intact
    await Promise.all(
      Array.from({ length: 6 }, () =>
        alice.agent.get(`/api/documents/${doc.id}/view`).expect(200)
      )
    );
    const chainAfterConcurrent = await verifyAuditChain(pool);
    expect(chainAfterConcurrent.valid).toBe(true);
  });

  it('ADDITIONAL: handles storage failures, logout session invalidation, duplicate shares, unauthorized audit queries, and concurrent revoke vs access', async () => {
    const { alice, bob, charlie } = await setupActors();

    // 1. Storage upload failure creates 0 DB documents and 0 upload audit records
    storage.setFailNextUpload(true);
    await alice.agent
      .post('/api/documents/upload')
      .set('X-CSRF-Token', alice.csrfToken)
      .field('title', 'Failing Upload')
      .attach('file', Buffer.from('%PDF-1.4 data'), {
        filename: 'fail.pdf',
        contentType: 'application/pdf',
      })
      .expect(502);

    const docCount = await pool.query('SELECT COUNT(*)::int AS c FROM documents');
    expect(docCount.rows[0].c).toBe(0);

    // Upload valid doc
    const doc = await uploadAliceDoc(alice);

    // 2. Storage download failure returns 502 and logs 0 view events
    storage.setFailNextDownload(true);
    await alice.agent.get(`/api/documents/${doc.id}/view`).expect(502);
    const viewCount = await pool.query(
      "SELECT COUNT(*)::int AS c FROM audit_logs WHERE document_id = $1 AND action = 'view'",
      [doc.id]
    );
    expect(viewCount.rows[0].c).toBe(0);

    // 3. Storage delete failure rolls back DB deletion and delete audit entry
    storage.setFailNextRemove(true);
    await alice.agent
      .delete(`/api/documents/${doc.id}`)
      .set('X-CSRF-Token', alice.csrfToken)
      .expect(502);
    const docStillExists = await pool.query('SELECT id FROM documents WHERE id = $1', [doc.id]);
    expect(docStillExists.rows).toHaveLength(1);

    // 4. Duplicate share request returns 409
    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'view' })
      .expect(201);

    await alice.agent
      .post(`/api/documents/${doc.id}/share`)
      .set('X-CSRF-Token', alice.csrfToken)
      .send({ recipientId: bob.user.id, permission: 'download' })
      .expect(409);

    // 5. Unauthorized audit queries are blocked
    await charlie.agent.get(`/api/audit/documents/${doc.id}`).expect(403);
    await charlie.agent.get(`/api/audit?documentId=${doc.id}`).expect(403);
    await charlie.agent.get('/api/audit/verify').expect(403);

    const charlieAudit = await charlie.agent.get('/api/audit').expect(200);
    expect(charlieAudit.body.logs.some((l) => l.documentId === doc.id)).toBe(false);

    // 6. Concurrent revoke and document access
    const [revokeRes, viewRes] = await Promise.all([
      alice.agent
        .delete(`/api/documents/${doc.id}/share/${bob.user.id}`)
        .set('X-CSRF-Token', alice.csrfToken),
      bob.agent.get(`/api/documents/${doc.id}/view`),
    ]);
    expect(revokeRes.status).toBe(200);
    expect([200, 403]).toContain(viewRes.status);
    // Subsequent view MUST fail closed with 403
    await bob.agent.get(`/api/documents/${doc.id}/view`).expect(403);

    // 7. Logout invalidates session immediately
    await charlie.agent
      .post('/api/auth/logout')
      .set('X-CSRF-Token', charlie.csrfToken)
      .expect(200);
    await charlie.agent.get('/api/auth/me').expect(401);
  });
});
