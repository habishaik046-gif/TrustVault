-- ============================================================================
-- TrustVault - Secure Document Sharing System
-- Migration: 002_constraints_and_audit_hardening.sql
-- Description: Hardens data integrity constraints and adds composite indexes
--              for authorization checks and audit log queries.
-- ============================================================================

BEGIN;

-- Normalize & constrain emails to lowercase trimmed format
ALTER TABLE users
  DROP CONSTRAINT IF EXISTS chk_users_email_normalized;
ALTER TABLE users
  ADD CONSTRAINT chk_users_email_normalized
  CHECK (email = LOWER(BTRIM(email)) AND email <> '');

-- Ensure document checksums are 64-character lowercase SHA-256 hex digests
ALTER TABLE documents
  DROP CONSTRAINT IF EXISTS chk_documents_sha256_hex;
ALTER TABLE documents
  ADD CONSTRAINT chk_documents_sha256_hex
  CHECK (sha256_checksum ~ '^[a-f0-9]{64}$');

-- Ensure storage_path is relative (no leading slash) and non-empty
ALTER TABLE documents
  DROP CONSTRAINT IF EXISTS chk_documents_storage_path_valid;
ALTER TABLE documents
  ADD CONSTRAINT chk_documents_storage_path_valid
  CHECK (BTRIM(storage_path) <> '' AND LEFT(storage_path, 1) <> '/');

-- Ensure audit hashes are valid 64-character lowercase SHA-256 hex digests
ALTER TABLE audit_logs
  DROP CONSTRAINT IF EXISTS chk_audit_logs_prev_hash_hex;
ALTER TABLE audit_logs
  ADD CONSTRAINT chk_audit_logs_prev_hash_hex
  CHECK (prev_hash ~ '^[a-f0-9]{64}$');

ALTER TABLE audit_logs
  DROP CONSTRAINT IF EXISTS chk_audit_logs_curr_hash_hex;
ALTER TABLE audit_logs
  ADD CONSTRAINT chk_audit_logs_curr_hash_hex
  CHECK (curr_hash ~ '^[a-f0-9]{64}$');

-- Composite indexes for frequent authorization & audit lookups
CREATE INDEX IF NOT EXISTS idx_users_role_active
  ON users (role, is_active);

CREATE INDEX IF NOT EXISTS idx_document_permissions_lookup
  ON document_permissions (document_id, user_id, permission);

CREATE INDEX IF NOT EXISTS idx_audit_logs_doc_created
  ON audit_logs (document_id, created_at DESC);

COMMIT;
