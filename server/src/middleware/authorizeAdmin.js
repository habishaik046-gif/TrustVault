import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

/**
 * Requires an authenticated actor with role === 'admin'.
 * Fails closed if req.actor is absent or role is anything other than 'admin'.
 */
export function requireAdmin(req, res, next) {
  if (!req.actor) {
    return next(new UnauthorizedError('Authentication required', 'AUTH_REQUIRED'));
  }

  if (req.actor.role !== 'admin') {
    return next(new ForbiddenError('Administrator privileges required', 'ADMIN_REQUIRED'));
  }

  return next();
}
