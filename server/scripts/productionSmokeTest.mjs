/**
 * Post-deployment production smoke & security verification script.
 * Usage:
 *   node scripts/productionSmokeTest.mjs --api https://your-api.onrender.com --client https://your-web.onrender.com
 */
import crypto from 'node:crypto';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--api') args.api = argv[i + 1];
    if (argv[i] === '--client') args.client = argv[i + 1];
  }
  return args;
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`SMOKE TEST FAILED: ${message}`);
  }
}

class SessionClient {
  constructor(apiBase) {
    this.apiBase = apiBase.replace(/\/+$/, '');
    this.cookies = new Map();
    this.csrfToken = null;
  }

  updateCookies(headers) {
    const setCookies = headers.getSetCookie?.() ?? [];
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) {
        this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
      }
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async request(path, { method = 'GET', body = null, headers = {}, isForm = false } = {}) {
    if (method !== 'GET' && !this.csrfToken) {
      const csrfRes = await this.request('/api/csrf-token');
      assert(csrfRes.status === 200, 'Failed to fetch /api/csrf-token');
      this.csrfToken = csrfRes.json.csrfToken;
    }

    const reqHeaders = { ...headers };
    const cookie = this.cookieHeader();
    if (cookie) reqHeaders.Cookie = cookie;
    if (method !== 'GET' && this.csrfToken) {
      reqHeaders['X-CSRF-Token'] = this.csrfToken;
    }
    if (body && !isForm) {
      reqHeaders['Content-Type'] = 'application/json';
    }

    const res = await fetch(`${this.apiBase}${path}`, {
      method,
      headers: reqHeaders,
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });

    this.updateCookies(res.headers);
    const contentType = res.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? await res.json() : null;
    const buffer = !json ? Buffer.from(await res.arrayBuffer()) : null;

    if (json?.csrfToken) {
      this.csrfToken = json.csrfToken;
    }
    return { status: res.status, headers: res.headers, json, buffer };
  }
}

async function run() {
  const { api, client } = parseArgs(process.argv.slice(2));
  if (!api || !client) {
    console.error('Usage: node scripts/productionSmokeTest.mjs --api <API_URL> --client <CLIENT_URL>');
    process.exit(1);
  }

  const runId = crypto.randomBytes(4).toString('hex');
  const password = `VaultSmoke!${runId}99`;

  // 1. Health & Client SPA check
  const health = await fetch(`${api.replace(/\/+$/, '')}/api/health`);
  const healthJson = await health.json();
  assert(health.status === 200 && healthJson.database === 'connected', '/api/health must report database connected');
  console.log('[OK] Backend /api/health connected');

  const spaRes = await fetch(`${client.replace(/\/+$/, '')}/dashboard`);
  const spaHtml = await spaRes.text();
  assert(spaRes.status === 200 && spaHtml.includes('<div id="root">'), 'Frontend SPA fallback route /dashboard failed');
  console.log('[OK] Frontend SPA routing verified');

  // 2. Create independent Alice, Bob, Charlie, David accounts
  const createActor = async (name) => {
    const sc = new SessionClient(api);
    const email = `smoke.${name}.${runId}@example.com`;
    const res = await sc.request('/api/auth/signup', {
      method: 'POST',
      body: { email, fullName: `Smoke ${name}`, password },
    });
    assert(res.status === 201, `Signup failed for ${name}: ${res.status}`);
    return { sc, user: res.json.user };
  };

  const alice = await createActor('alice');
  const bob = await createActor('bob');
  const charlie = await createActor('charlie');
  const david = await createActor('david');
  console.log('[OK] Created independent production test accounts (Alice, Bob, Charlie, David)');

  // 3. Alice uploads a real PDF
  const form = new FormData();
  form.append('title', `Smoke Doc ${runId}`);
  form.append('description', 'Production smoke verification');
  form.append(
    'file',
    new Blob(['%PDF-1.4\n%TrustVault smoke verification\n'], { type: 'application/pdf' }),
    `smoke-${runId}.pdf`
  );
  const uploadRes = await alice.sc.request('/api/documents/upload', {
    method: 'POST',
    body: form,
    isForm: true,
  });
  assert(uploadRes.status === 201, `Upload failed: ${uploadRes.status}`);
  const doc = uploadRes.json.document;
  assert(!doc.storagePath && !doc.storageBucket, 'Storage path/bucket leaked in upload response');
  console.log('[OK] Private document uploaded & sanitized');

  // 4. G1: Charlie unauthorized access refused
  assert((await charlie.sc.request(`/api/documents/${doc.id}`)).status === 403, 'Charlie GET metadata should be 403');
  assert((await charlie.sc.request(`/api/documents/${doc.id}/view`)).status === 403, 'Charlie view should be 403');
  assert((await charlie.sc.request(`/api/documents/${doc.id}/download`)).status === 403, 'Charlie download should be 403');
  console.log('[OK] G1 unauthorized access refused');

  // 5. G3: Share view with Bob, download with David
  assert(
    (
      await alice.sc.request(`/api/documents/${doc.id}/share`, {
        method: 'POST',
        body: { recipientId: bob.user.id, permission: 'view' },
      })
    ).status === 201,
    'Share with Bob failed'
  );
  assert(
    (
      await alice.sc.request(`/api/documents/${doc.id}/share`, {
        method: 'POST',
        body: { recipientId: david.user.id, permission: 'download' },
      })
    ).status === 201,
    'Share with David failed'
  );

  assert((await bob.sc.request(`/api/documents/${doc.id}/view`)).status === 200, 'Bob view should succeed');
  assert((await bob.sc.request(`/api/documents/${doc.id}/download`)).status === 403, 'Bob download must be 403');
  assert((await david.sc.request(`/api/documents/${doc.id}/view`)).status === 200, 'David view should succeed');
  assert((await david.sc.request(`/api/documents/${doc.id}/download`)).status === 200, 'David download should succeed');
  console.log('[OK] G3 view vs download enforcement verified');

  // 6. G4: Non-owners cannot share, revoke, or delete
  assert(
    (
      await bob.sc.request(`/api/documents/${doc.id}/share`, {
        method: 'POST',
        body: { recipientId: charlie.user.id, permission: 'view' },
      })
    ).status === 403,
    'Bob share must be 403'
  );
  assert(
    (await charlie.sc.request(`/api/documents/${doc.id}/share/${bob.user.id}`, { method: 'DELETE' })).status === 403,
    'Charlie revoke must be 403'
  );
  assert(
    (await bob.sc.request(`/api/documents/${doc.id}`, { method: 'DELETE' })).status === 403,
    'Bob delete must be 403'
  );
  console.log('[OK] G4 owner-only operations enforced');

  // 7. G2: Immediate revocation
  assert(
    (await alice.sc.request(`/api/documents/${doc.id}/share/${bob.user.id}`, { method: 'DELETE' })).status === 200,
    'Alice revoke failed'
  );
  assert((await bob.sc.request(`/api/documents/${doc.id}/view`)).status === 403, 'Bob view after revoke must be 403');
  assert((await bob.sc.request(`/api/documents/${doc.id}/download`)).status === 403, 'Bob download after revoke must be 403');
  console.log('[OK] G2 immediate revocation verified');

  // 8. G5: Audit log entries recorded for Alice's document, then cleanup document
  const auditRes = await alice.sc.request(`/api/audit/documents/${doc.id}`);
  assert(auditRes.status === 200, 'Alice audit fetch failed');
  const actions = auditRes.json.logs.map((l) => l.action);
  for (const expected of ['upload', 'share', 'view', 'download', 'revoke']) {
    assert(actions.includes(expected), `Missing audit action ${expected}`);
  }
  assert((await alice.sc.request(`/api/documents/${doc.id}`, { method: 'DELETE' })).status === 200, 'Cleanup delete failed');
  console.log('[OK] G5 audit entries verified & test document cleaned up');
  console.log('ALL PRODUCTION SMOKE CHECKS PASSED.');
}

run().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
