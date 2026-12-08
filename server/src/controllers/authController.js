import { getEnv } from '../config/env.js';
import { getSessionCookieOptions } from '../config/session.js';
import {
  recordLoginAudit,
  recordLogoutAudit,
  registerUser,
  verifyUserCredentials,
} from '../services/authService.js';
import { generateRandomToken } from '../utils/crypto.js';

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function buildRequestMetadata(req) {
  return {
    ip: req.ip ?? null,
    userAgent: req.get('user-agent')?.slice(0, 200) ?? null,
  };
}

export async function signupController(req, res, next) {
  try {
    const { email, fullName, password } = req.validated.body;
    const user = await registerUser({
      email,
      fullName,
      password,
      metadata: buildRequestMetadata(req),
    });

    await regenerateSession(req);
    req.session.userId = user.id;
    const csrfToken = generateRandomToken(32);
    req.session.csrfToken = csrfToken;
    await saveSession(req);

    return res.status(201).json({ user, csrfToken });
  } catch (err) {
    return next(err);
  }
}

export async function loginController(req, res, next) {
  try {
    const { email, password } = req.validated.body;
    const user = await verifyUserCredentials({ email, password });

    await regenerateSession(req);
    req.session.userId = user.id;
    const csrfToken = generateRandomToken(32);
    req.session.csrfToken = csrfToken;
    await saveSession(req);

    await recordLoginAudit({
      user,
      metadata: buildRequestMetadata(req),
    });

    return res.status(200).json({ user, csrfToken });
  } catch (err) {
    return next(err);
  }
}

export async function logoutController(req, res, next) {
  try {
    const actor = req.actor;
    const env = getEnv();

    await recordLogoutAudit({
      actor,
      metadata: buildRequestMetadata(req),
    });

    await destroySession(req);
    const { maxAge: _maxAge, ...clearOpts } = getSessionCookieOptions(env);
    res.clearCookie(env.SESSION_COOKIE_NAME, clearOpts);

    return res.status(200).json({ message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
}

export async function meController(req, res) {
  return res.status(200).json({ user: req.actor });
}
