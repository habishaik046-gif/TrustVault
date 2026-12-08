import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DB_SSL: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters long'),
  SESSION_COOKIE_NAME: z.string().min(1).default('trustvault.sid'),
  SESSION_COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).optional(),
  SESSION_MAX_AGE_MS: z.coerce.number().int().positive().default(86_400_000),
  SUPABASE_URL: z.string().url('SUPABASE_URL must be a valid URL'),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  SUPABASE_STORAGE_BUCKET: z.string().min(1).default('trustvault-documents'),
  MAX_FILE_SIZE_BYTES: z.coerce.number().int().positive().default(10_485_760),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),
});

let cachedEnv = null;

export function validateEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export function loadEnv({ forceReload = false } = {}) {
  if (cachedEnv && !forceReload) {
    return cachedEnv;
  }

  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  }

  cachedEnv = validateEnv(process.env);
  return cachedEnv;
}

export function getEnv() {
  if (!cachedEnv) {
    return loadEnv();
  }
  return cachedEnv;
}

export function setEnvForTesting(overrides) {
  cachedEnv = validateEnv(overrides);
  return cachedEnv;
}
