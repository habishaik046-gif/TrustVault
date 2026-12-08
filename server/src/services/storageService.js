
import { getStorageBucketName, getSupabaseClient } from '../config/supabase.js';
import { AppError } from '../utils/errors.js';

let customStorageAdapter = null;

export function setStorageAdapter(adapter) {
  customStorageAdapter = adapter;
}

export function resetStorageAdapter() {
  customStorageAdapter = null;
}

async function runStorageOperation(operation, callback) {
  try {
    return await callback();
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    const errors = {
      upload: ['Failed to upload document to private storage', 'STORAGE_UPLOAD_FAILED'],
      download: ['Failed to retrieve document from private storage', 'STORAGE_DOWNLOAD_FAILED'],
      remove: ['Failed to remove document from private storage', 'STORAGE_DELETE_FAILED'],
    };

    const [message, code] = errors[operation];
    throw new AppError(message, 502, code);
  }
}

function getDefaultSupabaseAdapter() {
  return {
    async upload({ bucket, storagePath, buffer, mimeType }) {
      const supabase = getSupabaseClient();
      const { error } = await supabase.storage
        .from(bucket)
        .upload(storagePath, buffer, {
          contentType: mimeType,
          upsert: false,
        });

      if (error) {
        throw new AppError(
          'Failed to upload document to private storage',
          502,
          'STORAGE_UPLOAD_FAILED'
        );
      }
    },

    async download({ bucket, storagePath }) {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.storage
        .from(bucket)
        .download(storagePath);

      if (error || !data) {
        throw new AppError(
          'Failed to retrieve document from private storage',
          502,
          'STORAGE_DOWNLOAD_FAILED'
        );
      }

      return Buffer.from(await data.arrayBuffer());
    },

    async remove({ bucket, storagePath }) {
      const supabase = getSupabaseClient();
      const { error } = await supabase.storage
        .from(bucket)
        .remove([storagePath]);

      if (error) {
        throw new AppError(
          'Failed to remove document from private storage',
          502,
          'STORAGE_DELETE_FAILED'
        );
      }
    },
  };
}

function resolveAdapter() {
  return customStorageAdapter ?? getDefaultSupabaseAdapter();
}

export async function uploadPrivateObject({ storagePath, buffer, mimeType }) {
  const bucket = getStorageBucketName();

  await runStorageOperation('upload', () =>
    resolveAdapter().upload({ bucket, storagePath, buffer, mimeType })
  );

  return { bucket, storagePath };
}

export async function downloadPrivateObject({ bucket, storagePath }) {
  const targetBucket = bucket || getStorageBucketName();

  return runStorageOperation('download', () =>
    resolveAdapter().download({ bucket: targetBucket, storagePath })
  );
}

export async function deletePrivateObject({ bucket, storagePath }) {
  const targetBucket = bucket || getStorageBucketName();

  return runStorageOperation('remove', () =>
    resolveAdapter().remove({ bucket: targetBucket, storagePath })
  );
}
