import { queryOne, queryMany } from '../query.js';

export async function findUserByEmail(email, client = null) {
  return queryOne(
    `SELECT id, email, full_name, password_hash, role, is_active, created_at, updated_at
     FROM users
     WHERE email = LOWER(BTRIM($1))`,
    [email],
    client
  );
}

export async function findUserById(id, client = null) {
  return queryOne(
    `SELECT id, email, full_name, role, is_active, created_at, updated_at
     FROM users
     WHERE id = $1`,
    [id],
    client
  );
}

export async function createUser({ email, fullName, passwordHash }, client) {
  return queryOne(
    `INSERT INTO users (email, full_name, password_hash, role)
     VALUES (LOWER(BTRIM($1)), BTRIM($2), $3, 'user')
     RETURNING id, email, full_name, role, is_active, created_at, updated_at`,
    [email, fullName, passwordHash],
    client
  );
}

export async function listUsersForAdmin({ limit = 50, offset = 0 }, client = null) {
  return queryMany(
    `SELECT id, email, full_name, role, is_active, created_at, updated_at
     FROM users
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, offset],
    client
  );
}

export async function countUsers(client = null) {
  const row = await queryOne(
    `SELECT
       COUNT(*)::int AS total_users,
       COUNT(*) FILTER (WHERE is_active = TRUE)::int AS active_users,
       COUNT(*) FILTER (WHERE role = 'admin')::int AS admin_users
     FROM users`,
    [],
    client
  );
  return row;
}
