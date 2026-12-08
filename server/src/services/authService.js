import bcrypt from 'bcrypt';
import { getEnv } from '../config/env.js';
import { withTransaction } from '../db/transaction.js';
import { createUser, findUserByEmail } from '../db/repositories/userRepository.js';
import { recordAuditEvent } from './auditService.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';

// Precomputed bcrypt hash used for constant-time dummy comparison when email is unknown
const DUMMY_BCRYPT_HASH =
  '$2b$10$CwTycUXWue0Thq9StjUM0uJ8u1qG4fD5M7m1qJ9p8Q3H8r2vF1uOa';

export function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    createdAt: user.created_at,
  };
}

export async function registerUser({ email, fullName, password, metadata = {} }) {
  const env = getEnv();
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);

  try {
    return await withTransaction(async (client) => {
      const existing = await findUserByEmail(email, client);
      if (existing) {
        throw new ConflictError(
          'Unable to complete registration with the provided details',
          'REGISTRATION_CONFLICT'
        );
      }

      const user = await createUser({ email, fullName, passwordHash }, client);

      await recordAuditEvent(client, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'register',
        documentId: null,
        metadata,
      });

      return sanitizeUser(user);
    });
  } catch (err) {
    if (err?.code === '23505') {
      throw new ConflictError(
        'Unable to complete registration with the provided details',
        'REGISTRATION_CONFLICT'
      );
    }
    throw err;
  }
}

export async function verifyUserCredentials({ email, password }) {
  const user = await findUserByEmail(email);

  // Run bcrypt.compare even when user does not exist to reduce timing differences
  const hashToCheck = user ? user.password_hash : DUMMY_BCRYPT_HASH;
  const passwordMatches = await bcrypt.compare(password, hashToCheck);

  if (!user || !user.is_active || !passwordMatches) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  return sanitizeUser(user);
}

export async function recordLoginAudit({ user, metadata = {} }) {
  return withTransaction(async (client) => {
    return recordAuditEvent(client, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'login',
      documentId: null,
      metadata,
    });
  });
}

export async function recordLogoutAudit({ actor, metadata = {} }) {
  return withTransaction(async (client) => {
    return recordAuditEvent(client, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'logout',
      documentId: null,
      metadata,
    });
  });
}
