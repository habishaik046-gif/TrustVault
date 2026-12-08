# TrustVault – Secure Document Sharing System

TrustVault is a security-first full-stack document sharing platform built with React, Vite, Tailwind CSS, Axios, Node.js, Express, Supabase PostgreSQL, and a private Supabase Storage bucket.

---

## Core Security Architecture

1. **Server-Side Session Authentication**
   - Passwords hashed with `bcrypt` (`BCRYPT_ROUNDS=12`).
   - Sessions persisted in PostgreSQL (`sessions` table via `connect-pg-simple`), never in `localStorage` or client JWTs.
   - `HttpOnly`, `SameSite=lax`, and `Secure` (in production) cookies.
   - Session regeneration (`req.session.regenerate`) and CSRF token rotation on login/signup; session destruction on logout.

2. **Private Storage & Authenticated Streaming**
   - All uploaded documents default to `is_private = TRUE` and are stored inside a **private** Supabase Storage bucket (`assertPrivateBucket()` fails closed if public).
   - Magic-byte signature & extension validation (`verifyFileSignature`) blocks MIME-type spoofing and executable/HTML/SVG uploads.
   - Public storage URLs and long-lived signed URLs are never generated or exposed; `storage_path` and `storage_bucket` are stripped from all API responses.
   - `/api/documents/:id/view` and `/api/documents/:id/download` stream bytes through Express with `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

3. **Real-Time PostgreSQL Authorization & Immediate Revocation**
   - Actor identity is derived exclusively from `req.session.userId`.
   - `requireDocumentPermission` checks live `document_permissions` rows on every request; `fetchDocumentContentWithAudit` re-verifies with `FOR SHARE` inside the transaction before fetching from storage.
   - `view` grants cannot download (`403 DOWNLOAD_NOT_PERMITTED`); revoking a share (`DELETE /api/documents/:id/share/:userId`) immediately blocks subsequent requests.

4. **Tamper-Evident Append-Only Audit Trail**
   - PostgreSQL `BEFORE UPDATE`, `BEFORE DELETE`, and `BEFORE TRUNCATE` triggers reject mutations on `audit_logs`.
   - Transactional SHA-256 hash chaining (`prev_hash -> curr_hash`) serialized via `pg_advisory_xact_lock(987654321)`.
   - Logs `register`, `login`, `logout`, `upload`, `view`, `download`, `share`, `revoke`, and `delete` only after actions succeed.

---

## Project Structure

```text
TrustVault/
├── .env.example
├── .gitignore
├── README.md
├── THREATS.md
├── PROMPTS.md
├── client/                     # React + Vite + Tailwind CSS + Axios frontend
│   ├── package.json
│   ├── vitest.config.js
│   ├── .env.example
│   └── src/
│       ├── api/                # Axios client (credentials + in-memory CSRF) & blob streaming
│       ├── components/         # Layout, native <dialog> modals, tables, guards
│       ├── context/            # AuthContext (session lifecycle)
│       ├── pages/              # All 10 pages
│       ├── tests/              # Frontend Vitest + React Testing Library suite
│       └── utils/
└── server/                     # Node.js + Express backend
    ├── API.md                  # Endpoint reference & curl examples
    ├── package.json
    ├── .env.example
    ├── migrations/             # Versioned SQL migrations + migrate.js runner
    ├── src/
    │   ├── config/             # Env validation (Zod), DB pool, Supabase, sessions
    │   ├── controllers/
    │   ├── db/                 # Query helpers, transactions, parameterized repositories
    │   ├── middleware/         # Auth, admin, documentAuth, CSRF, Helmet, rate limit, upload
    │   ├── routes/
    │   ├── services/
    │   └── utils/
    └── tests/                  # Unit, security, and PostgreSQL integration suites
```

---

## Setup, Migrations & Running Locally (Windows PowerShell)

### 1. Configure Environment Variables
```powershell
cd C:\TrustVault
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```
Edit `C:\TrustVault\server\.env` with your Supabase `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, private bucket name (`trustvault-documents`), and a 64+ character `SESSION_SECRET`.

### 2. Install Dependencies
```powershell
cd C:\TrustVault\server
npm install

cd C:\TrustVault\client
npm install
```

### 3. Apply Database Migrations
```powershell
cd C:\TrustVault\server
npm run migrate
node migrations/migrate.js --status
```
*(To bootstrap your first admin account after signing up in the UI, promote the user directly in PostgreSQL: `UPDATE users SET role = 'admin' WHERE email = 'admin@yourdomain.com';`)*

### 4. Run Backend & Frontend
**Terminal 1 (Backend on `http://localhost:5000`):**
```powershell
cd C:\TrustVault\server
npm run dev
```

**Terminal 2 (Frontend on `http://localhost:5173`):**
```powershell
cd C:\TrustVault\client
npm run dev
```

---

## Running Automated Tests

**Backend tests (set `TEST_DATABASE_URL` or `DATABASE_URL` in `server/.env` to also execute the real PostgreSQL G1–G5 integration suites):**
```powershell
cd C:\TrustVault\server
npm test
```

**Frontend tests & production build:**
```powershell
cd C:\TrustVault\client
npm test
npm run build
```

---

## Production Deployment (Render + Supabase)

> Keep your GitHub repository **private** before the permitted deadline. Never commit `.env` files or service role keys.

A ready-to-use Render Blueprint is included at [render.yaml](file:///C:/TrustVault/render.yaml):

1. **Supabase Setup (Database + Private Storage):**
   - Create a Supabase project and copy the PostgreSQL `DATABASE_URL` (with SSL enabled).
   - Create a **private** Storage bucket named `trustvault-documents` (ensure **Public bucket = OFF**).
   - Copy `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-side only).
2. **Pass the Pre-Deploy Security Gate Locally First:**
   ```powershell
   cd C:\TrustVault\server
   $env:TEST_DATABASE_URL = "postgresql://..." # dedicated test DB
   npm test
   ```
   Confirm **G1, G2, G3, G4, and G5** all pass with `0 skipped` and `0 failed`.
3. **Deploy to Render via Blueprint (`render.yaml`):**
   - Push the private repository to GitHub.
   - In Render Dashboard, create a **Blueprint** pointing to your private repo (`render.yaml`):
     - **Backend Web Service (`trustvault-api`)**: runs `npm run migrate && npm start`, exposes `/api/health`, uses `trust proxy = 1`, `cookie.secure = true`, and `SESSION_COOKIE_SAMESITE=none` (required because `.onrender.com` subdomains are cross-site).
     - **Frontend Static Site (`trustvault-web`)**: builds `client/dist` (`npm install && npm run build`) and configures SPA fallback rewrite `/* -> /index.html` (plus `client/public/_redirects`).
   - Set `CLIENT_ORIGIN` on `trustvault-api` to your Render Static Site HTTPS URL (e.g. `https://trustvault-web.onrender.com`), and `VITE_API_BASE_URL` on `trustvault-web` to `https://trustvault-api.onrender.com/api`.
4. **Run Post-Deploy Production Smoke Verification:**
   ```powershell
   cd C:\TrustVault\server
   npm run smoke -- --api https://trustvault-api.onrender.com --client https://trustvault-web.onrender.com
   ```
