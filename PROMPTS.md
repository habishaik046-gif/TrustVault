# TrustVault Engineering & Prompt Log (`PROMPTS.md`)

This document records the 5-phase engineering progression of **TrustVault**, including real defects and security gaps discovered and corrected along the way.

---

## Phase 1: Folder Structure, Packages, Schema & Architecture Docs
- Separated `/client` (React + Vite + Tailwind CSS + Lucide React) and `/server` (Node.js + Express + PostgreSQL + Supabase Storage).
- Designed `001_initial_schema.sql` with append-only PostgreSQL triggers (`BEFORE UPDATE`, `BEFORE DELETE`, `BEFORE TRUNCATE`) on `audit_logs`.

## Phase 2: Backend Foundation, Migrations & Security Middleware
- Added versioned migration runner (`server/migrations/migrate.js`) with `schema_migrations` checksum verification and `pg_advisory_lock`.
- Implemented `env.js` (Zod), `db.js`, `supabase.js` (`assertPrivateBucket`), `session.js` (`connect-pg-simple`), `query.js`, `transaction.js`, `requireAuth`, `requireAdmin`, `requireDocumentOwner`, `requireDocumentPermission`, `csrfProtection`, `securityHeaders`, `rateLimiters`, and `auditService.js`.

## Phase 3: Backend APIs & Security Integration Suite
- Implemented Authentication (`/api/auth/*`), Document Upload/List/Stream/Delete (`/api/documents/*`), Sharing/Revocation (`/api/documents/:id/share*`), Audit Queries/Verification (`/api/audit/*`), and Admin Console APIs (`/api/admin/*`), plus `server/API.md`.
- **Mistake & Correction #1:** In `upload.js`, `sanitizeFilename('my report (final).pdf')` initially produced `my_report__final_.pdf` with consecutive underscores, caught by `phase3.routes.test.js`. Fixed by collapsing consecutive underscores (`replace(/_+/g, '_')`).

## Phase 4: React + Tailwind + Axios Frontend (10 Pages)
- Built `client/src/api/client.js` (Axios with `withCredentials: true`, in-memory CSRF token handling, `Blob` error parsing, `401` session expiration handling), `AuthContext.jsx`, 14 reusable components (including native `<dialog>` modals per `modern-web-guidance`), and all 10 application pages.
- **Key Architectural Discipline:** Kept `GET /api/audit/verify` admin-only on the UI instead of faking verification for standard users, and keyed `<Routes>` by `user?.id || 'anonymous'` so logout or user switch resets all component state.

## Phase 5: Security Hardening, Test Verification & Documentation
- **Security Gap Found & Fixed #1 (MIME-Type Spoofing):** `upload.js` previously trusted the HTTP multipart `mimetype` header alone. Added `verifyFileSignature()` checking both file extension matching and magic bytes (`%PDF-`, PNG, JPEG, WEBP, OOXML ZIP, OLE2, JSON parsing, NUL/PE/ELF rejection).
- **Security Gap Found & Fixed #2 (Inline Stream Sandboxing):** Added `Content-Security-Policy: script-src 'none'; base-uri 'none'; form-action 'none'` to streamed document responses in `documentController.js`.
- **Security Gap Found & Fixed #3 (Secret Redaction in Logs):** Added `redactSecrets()` in `errorHandler.js` to scrub PostgreSQL URLs, JWTs, and Bearer tokens before logging unhandled errors.
- **Test Issue Found & Fixed #4 (Frontend Async Assertions):** Initial `App.test.jsx` runs failed on synchronous `getByText` queries before page `useEffect` hooks resolved and on duplicate `Sign Out` / heading queries across `Header` and page body. Updated tests to wait properly on async state transitions and target specific roles/buttons.

## Phase 6: Production Deployment Readiness (Render + Supabase)
- **Deployment Config Issue Found & Fixed #1 (Cross-Origin Render Cookies):** `.onrender.com` is on the Public Suffix List, so `trustvault-web.onrender.com` and `trustvault-api.onrender.com` are cross-site. `SameSite=lax` would have caused browsers to drop `trustvault.sid` on production API calls. Updated `env.js`, `session.js` (`getSessionCookieOptions`), and `authController.js` so production defaults to `SameSite=none; Secure; HttpOnly`.
- **Added Render Infrastructure & Smoke Verification:** Created `render.yaml` (Web Service + Static Site with `/* -> /index.html` SPA rewrite), `client/public/_redirects`, and `server/scripts/productionSmokeTest.mjs` (`npm run smoke`).
