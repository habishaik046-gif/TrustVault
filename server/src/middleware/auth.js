import { queryOne } from '../db/query.js';
import { UnauthorizedError } from '../utils/errors.js';

/**
 * Authenticates requests exclusively from the server-side Express session.
 * Never trusts actor/user IDs supplied in request headers, query params, or bodies.
 * Verifies the user still exists and is active in PostgreSQL on every request.
 */
export async function requireAuth(req, res, next) {
  try {
    const sessionUserId = req.session?.userId;
    if (!sessionUserId || typeof sessionUserId !== 'string') {
      return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
    }

    const user = await queryOne(
      `SELECT id, email, full_name, role, is_active
       FROM users
       WHERE id = $1`,
      [sessionUserId]
    );

    if (!user || !user.is_active) {
      return next(new UnauthorizedError('Session is no longer valid', 'INVALID_SESSION'));
    }

    req.actor = {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}
