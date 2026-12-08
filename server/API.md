# TrustVault Backend API Documentation

Base URL (local development): `http://localhost:5000/api`

All authenticated endpoints use **PostgreSQL-backed HttpOnly session cookies** (`trustvault.sid`).  
All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) require an `X-CSRF-Token` header obtained from `GET /api/csrf-token` (or rotated on login/signup).

---

## 1. System & CSRF

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Verifies API and PostgreSQL connectivity |
| `GET` | `/api/csrf-token` | Public | Issues/returns a session-bound `csrfToken` |

---

## 2. Authentication (`/api/auth`)

| Method | Path | Auth | CSRF | Description |
|---|---|---|---|---|
| `POST` | `/api/auth/signup` | Public | Yes | Registers a new user (`role` is always `'user'`), starts session, logs `register` |
| `POST` | `/api/auth/login` | Public | Yes | Verifies bcrypt password, regenerates session, logs `login` |
| `POST` | `/api/auth/logout` | Required | Yes | Logs `logout`, destroys PostgreSQL session, clears cookie |
| `GET` | `/api/auth/me` | Required | No | Returns the authenticated actor profile from session |

**Signup / Login Request Body:**
- Signup: `{ "email": "alice@example.com", "fullName": "Alice Smith", "password": "StrongPassword!123" }`
- Login: `{ "email": "alice@example.com", "password": "StrongPassword!123" }`

---

## 3. Documents (`/api/documents`)

All routes require authentication (`401` if unauthenticated). Internal `storage_path` and `storage_bucket` fields are never returned.

| Method | Path | Authorization | CSRF | Description |
|---|---|---|---|---|
| `POST` | `/api/documents/upload` | Authenticated user | Yes | Multipart upload (`file`, `title`, optional `description`) to private Supabase bucket; logs `upload` |
| `GET` | `/api/documents?scope=all\|owned\|shared` | Authenticated user | No | Lists documents owned by or shared with the caller |
| `GET` | `/api/documents/:id` | Owner or active share (`view` / `download`) | No | Returns sanitized document metadata and caller's access level |
| `GET` | `/api/documents/:id/view` | Owner or active share (`view` / `download`) | No | Streams file inline (`Content-Disposition: inline`) through Express; logs `view` |
| `GET` | `/api/documents/:id/download` | Owner or active share (`download` only) | No | Streams file as attachment (`Content-Disposition: attachment`); logs `download` |
| `DELETE` | `/api/documents/:id` | Owner or Admin | Yes | Deletes document record, removes object from private storage, logs `delete` |

---

## 4. Document Sharing (`/api/documents/:id/share*`)

All routes require authentication and **document owner** (or admin) verification (`403` for non-owners).

| Method | Path | CSRF | Description |
|---|---|---|---|
| `POST` | `/api/documents/:id/share` | Yes | Shares document with registered user (`recipientId` or `recipientEmail`, `permission: "view" \| "download"`). Rejects duplicates (`409`). Logs `share`. |
| `GET` | `/api/documents/:id/shares` | No | Lists active shares for the document |
| `DELETE` | `/api/documents/:id/share/:userId` | Yes | Immediately revokes user access in PostgreSQL and logs `revoke` |

---

## 5. Audit Logs (`/api/audit`)

All routes require authentication. Audit rows are append-only (PostgreSQL triggers block `UPDATE`, `DELETE`, and `TRUNCATE`).

| Method | Path | Authorization | Description |
|---|---|---|---|
| `GET` | `/api/audit?action=&documentId=&limit=50&offset=0` | Owner (own docs/auth events) or Admin (all) | Paginated audit trail strictly scoped before pagination |
| `GET` | `/api/audit/documents/:id?limit=50&offset=0` | Document owner or Admin | Audit events for a specific document |
| `GET` | `/api/audit/verify` | Admin only | Verifies the SHA-256 hash chain across all `audit_logs` rows |

---

## 6. Admin (`/api/admin`)

All routes require `requireAuth` and `requireAdmin` (`403` for ordinary users).

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/admin/stats` | System-wide user, document, share, audit counts, and hash-chain verification |
| `GET` | `/api/admin/users?limit=50&offset=0` | Sanitized user directory |
| `GET` | `/api/admin/documents?limit=50&offset=0` | System-wide sanitized document list |
| `GET` | `/api/admin/audit?action=&actorId=&documentId=&limit=50&offset=0` | System-wide paginated audit log |

---

## Sample `curl.exe` Flow (Windows PowerShell)

```powershell
# 1. Fetch CSRF token and save session cookie
curl.exe -c cookies.txt http://localhost:5000/api/csrf-token

# 2. Sign up (replace <CSRF_TOKEN> with token from step 1)
curl.exe -b cookies.txt -c cookies.txt `
  -X POST http://localhost:5000/api/auth/signup `
  -H "Content-Type: application/json" `
  -H "X-CSRF-Token: <CSRF_TOKEN>" `
  -d "{\"email\":\"alice@example.com\",\"fullName\":\"Alice\",\"password\":\"SuperSecurePass!1\"}"

# 3. Upload a private document (use the new csrfToken returned by signup/login)
curl.exe -b cookies.txt `
  -X POST http://localhost:5000/api/documents/upload `
  -H "X-CSRF-Token: <NEW_CSRF_TOKEN>" `
  -F "title=Q4 Confidential" `
  -F "file=@C:\path\to\report.pdf;type=application/pdf"
```
