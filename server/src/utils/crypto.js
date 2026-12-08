import crypto from 'node:crypto';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

/**
 * Computes a lowercase hex SHA-256 digest.
 */
export function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Recursively produces deterministic JSON with sorted object keys
 * so hash verification matches across insertions and reads.
 */
export function canonicalizeJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  const pairs = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalizeJson(value[key])}`
  );
  return `{${pairs.join(',')}}`;
}

/**
 * Computes the tamper-evident SHA-256 hash for an audit log record.
 */
export function computeAuditHash({
  prevHash,
  actorId,
  actorEmail,
  action,
  documentId,
  targetUserId,
  metadata,
  timestampIso,
}) {
  const payload = canonicalizeJson({
    prevHash,
    actorId: actorId ?? null,
    actorEmail,
    action,
    documentId: documentId ?? null,
    targetUserId: targetUserId ?? null,
    metadata: metadata ?? {},
    timestampIso,
  });
  return sha256Hex(payload);
}

/**
 * Constant-time comparison of two UTF-8 strings (e.g., CSRF tokens or hex hashes).
 */
export function timingSafeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates a cryptographically secure random hex token.
 */
export function generateRandomToken(byteLength = 32) {
  return crypto.randomBytes(byteLength).toString('hex');
}
