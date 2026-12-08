# TrustVault Threat Model & Test Evidence (`THREATS.md`)

This document outlines the primary security threats considered in the design of **TrustVault**, the technical controls implemented, and the current verification status.

---

## 1. Broken Object Level Authorization (BOLA / IDOR)
- **Threat:** An authenticated attacker guesses or enumerates another user's document UUID (`GET /api/documents/:id`, `GET /api/documents/:id/view`, `GET /api/documents/:id/download`, `POST /api/documents/:id/share`, `DELETE /api/documents/:id`) or supplies a spoofed `userId`.
- **Mitigations:**
  - Actor identity is derived exclusively from `req.session.userId` inside `requireAuth` (`server/src/middleware/auth.js`). Any user ID in query/body/headers is ignored.
  - UUID validation + live PostgreSQL ownership/share checks run on every request (`server/src/middleware/documentAuth.js`).
  - Unauthorized attempts fail closed with `401`, `403`, or `404`.
- **Verification Status:**
  - Middleware HTTP authorization verified locally in `server/tests/middleware.security.test.js`.
  - End-to-end PostgreSQL G1 tests implemented in `server/tests/security.g1_g5.integration.test.js` (requires configured `TEST_DATABASE_URL` / `DATABASE_URL` to execute).

## 2. Privilege Escalation (View-Only Bypassing to Download & Self-Promotion to Admin)
- **Threat:** A `view`-only user calls `/download` directly, or a user passes `role: "admin"` during signup.
- **Mitigations:**
  - `requireDocumentPermission('download')` rejects `view` grants with `403 DOWNLOAD_NOT_PERMITTED` and re-verifies inside a `FOR SHARE` database transaction before streaming bytes.
  - `signupBodySchema` uses Zod `.strict()` (rejects unexpected `role` fields with `400`), and `createUser` hardcodes `role = 'user'`.
  - `requireAdmin` enforces `req.actor.role === 'admin'` on all `/api/admin/*` and `/api/audit/verify` endpoints.
- **Verification Status:**
  - Role mass-assignment rejection (`400`), admin guard (`403`), and view-only download rejection (`403`) verified in `server/tests/phase3.routes.test.js` and `server/tests/middleware.security.test.js`.
  - Live PostgreSQL G3/G4 integration tests implemented in `server/tests/security.g1_g5.integration.test.js` (skipped until DB is configured).

## 3. Stale Access After Revocation
- **Threat:** A revoked user continues accessing documents via cached permissions, bookmarks, or signed storage URLs.
- **Mitigations:**
  - Public storage URLs and long-lived signed URLs are never generated.
  - Files stream through Express with `Cache-Control: no-store, no-cache, must-revalidate, private`.
  - `DELETE /api/documents/:id/share/:userId` immediately deletes the `document_permissions` row; `fetchDocumentContentWithAudit` re-checks `document_permissions` with `FOR SHARE` inside the transaction before retrieving bytes.
- **Verification Status:**
  - Middleware immediate revocation verified in `server/tests/middleware.security.test.js`.
  - Concurrent revoke vs view & G2 real PostgreSQL tests implemented in `server/tests/security.g1_g5.integration.test.js` (skipped until DB is configured).

## 4. Storage Credential & Private Bucket Exposure
- **Threat:** Leakage of `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, or direct storage URLs to React or error logs.
- **Mitigations:**
  - `SUPABASE_SERVICE_ROLE_KEY` exists only in `server/.env`.
  - `assertPrivateBucket()` fails closed at server startup if the bucket is public.
  - `sanitizeDocumentForClient()` strips `storage_path` and `storage_bucket` from all API responses.
  - `redactSecrets()` scrubs PostgreSQL URIs, JWTs, and Bearer tokens from error logs.
- **Verification Status:**
  - Automated scan of `client/src`, `client/.env.example`, and `client/dist/assets` plus `redactSecrets()` and `sanitizeDocumentForClient()` passed in `server/tests/security.advanced.test.js` and `server/tests/phase3.routes.test.js`.

## 5. CSRF, Session Fixation & Brute Force
- **Threat:** Cross-site state-changing requests, session fixation across login, or credential brute-forcing.
- **Mitigations:**
  - `HttpOnly`, `Secure` (in production), and `SameSite=none` in cross-origin Render production deployments (or `SameSite=lax` in local dev) session cookies persisted in PostgreSQL (`sessions` table).
  - Session regeneration (`req.session.regenerate`) + CSRF token rotation on login and signup.
  - Synchronizer CSRF token (`X-CSRF-Token`) checked with `crypto.timingSafeEqual` on all `POST`/`PUT`/`PATCH`/`DELETE` routes (neutralizing CSRF even with `SameSite=none`).
  - `express-rate-limit` on `/api` and `/api/auth`.
- **Verification Status:**
  - CSRF rejection, session ID regeneration across login, `getSessionCookieOptions` production flags, and `429 AUTH_RATE_LIMITED` enforcement verified in `server/tests/middleware.security.test.js` and `server/tests/security.advanced.test.js`.

## 6. Malicious File Uploads, MIME Spoofing, Path Traversal & XSS
- **Threat:** Attackers upload HTML/SVG/executables disguised as `application/pdf`, traverse filenames (`../../`), or trigger script execution during inline viewing.
- **Mitigations:**
  - Strict `ALLOWED_MIME_TYPES` allowlist (no HTML, SVG, or JS).
  - `verifyFileSignature()` validates both filename extension and magic bytes (`%PDF-`, PNG, JPEG, WEBP, ZIP/OOXML, OLE2, JSON parsing, NUL-byte and PE/ELF header rejection).
  - `sanitizeFilename()` strips paths, null bytes, and special characters.
  - Streamed `/view` responses include `X-Content-Type-Options: nosniff` and `Content-Security-Policy: script-src 'none'; base-uri 'none'; form-action 'none'`.
- **Verification Status:**
  - Verified in `server/tests/security.advanced.test.js` and `server/tests/phase3.routes.test.js`.

## 7. Audit Log Tampering & Concurrency Races
- **Threat:** Altering/deleting audit records or forking the SHA-256 hash chain under concurrent requests.
- **Mitigations:**
  - PostgreSQL `BEFORE UPDATE`, `BEFORE DELETE`, and `BEFORE TRUNCATE` triggers reject mutations on `audit_logs`.
  - `recordAuditEvent()` acquires `pg_advisory_xact_lock(987654321)` inside the action's transaction and chains `prev_hash -> curr_hash` using canonical JSON + SHA-256.
- **Verification Status:**
  - Hash chaining, tamper detection, and transaction rollback logic verified in `server/tests/middleware.security.test.js`.
  - Real PostgreSQL trigger enforcement and 10-way concurrent `Promise.all` writes implemented in `server/tests/database.integration.test.js` and `server/tests/security.g1_g5.integration.test.js` (skipped until DB is configured).
