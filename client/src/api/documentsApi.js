import { apiClient } from './client.js';

/**
 * Fetches an authorized inline view stream via Express (never direct storage URLs).
 */
export async function fetchAuthorizedViewBlob(documentId, mimeType) {
  const res = await apiClient.get(`/documents/${documentId}/view`, {
    responseType: 'blob',
    headers: { 'Cache-Control': 'no-store' },
  });

  const blob = res.data;
  const resolvedMime = mimeType || blob.type;
  const isText =
    resolvedMime === 'text/plain' ||
    resolvedMime === 'text/csv' ||
    resolvedMime === 'application/json';

  if (isText) {
    const textContent = await blob.text();
    return { objectUrl: null, textContent, mimeType: resolvedMime };
  }

  const objectUrl = URL.createObjectURL(blob);
  return { objectUrl, textContent: null, mimeType: resolvedMime };
}

/**
 * Streams an authorized file download via Express and triggers browser save.
 */
export async function triggerAuthorizedDownload(documentId, filename) {
  const res = await apiClient.get(`/documents/${documentId}/download`, {
    responseType: 'blob',
    headers: { 'Cache-Control': 'no-store' },
  });

  const url = URL.createObjectURL(res.data);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename || 'document';
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
