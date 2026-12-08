import { ForbiddenError } from '../utils/errors.js';
import { generateRandomToken, timingSafeCompare } from '../utils/crypto.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Ensures a CSRF secret token is stored in the server-side session.
 */
export function ensureCsrfToken(req) {
  if (!req.session) {
    throw new Error('Session middleware must be mounted before CSRF middleware');
  }
  if (!req.session.csrfToken) {
    req.session.csrfToken = generateRandomToken(32);
  }
  return req.session.csrfToken;
}

/**
 * Route handler that issues/returns the session-bound CSRF token.
 */
export function csrfTokenHandler(req, res, next) {
  try {
    const token = ensureCsrfToken(req);
    req.session.save((err) => {
      if (err) {
        return next(err);
      }
      res.set('Cache-Control', 'no-store');
      return res.json({ csrfToken: token });
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Validates X-CSRF-Token on all state-changing requests against the session token.
 * Fails closed if the session or token is missing or mismatched.
 */
export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const sessionToken = req.session?.csrfToken;
  const headerToken = req.get('x-csrf-token');

  if (!sessionToken || !headerToken || !timingSafeCompare(headerToken, sessionToken)) {
    return next(new ForbiddenError('Invalid or missing CSRF token', 'CSRF_INVALID'));
  }

  return next();
}
