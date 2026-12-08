import { createClient } from '@supabase/supabase-js';
import { getEnv } from './env.js';

let supabaseClient = null;

/**
 * Creates the server-only Supabase admin client using the Service Role key.
 * NEVER expose this client or key to the frontend.
 * NEVER generate public URLs or long-lived signed URLs from this client.
 */
export function getSupabaseClient() {
  if (!supabaseClient) {
    const env = getEnv();
    supabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return supabaseClient;
}

export function getStorageBucketName() {
  return getEnv().SUPABASE_STORAGE_BUCKET;
}

/**
 * Verifies at startup/admin check that the configured bucket exists and is PRIVATE.
 * Fails closed if the bucket is public or unreachable.
 */
export async function assertPrivateBucket() {
  const client = getSupabaseClient();
  const bucketName = getStorageBucketName();
  const { data, error } = await client.storage.getBucket(bucketName);

  if (error || !data) {
    throw new Error(`Supabase private bucket "${bucketName}" could not be verified: ${error?.message ?? 'missing'}`);
  }
  if (data.public === true) {
    throw new Error(`SECURITY VIOLATION: Supabase bucket "${bucketName}" is configured as PUBLIC.`);
  }
  return data;
}
