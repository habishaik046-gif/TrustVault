import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

// Kept strictly in memory (never localStorage) to prevent token leakage
let inMemoryCsrfToken = null;
let csrfPromise = null;
let unauthorizedHandler = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = token || null;
}

export function clearCsrfToken() {
  inMemoryCsrfToken = null;
  csrfPromise = null;
}

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 30000,
});

export async function fetchCsrfToken({ forceRefresh = false } = {}) {
  if (inMemoryCsrfToken && !forceRefresh) {
    return inMemoryCsrfToken;
  }
  if (!csrfPromise || forceRefresh) {
    csrfPromise = apiClient
      .get('/csrf-token')
      .then((res) => {
        inMemoryCsrfToken = res.data?.csrfToken ?? null;
        return inMemoryCsrfToken;
      })
      .finally(() => {
        csrfPromise = null;
      });
  }
  return csrfPromise;
}

const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete']);

apiClient.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toLowerCase();
  if (MUTATING_METHODS.has(method)) {
    const token = await fetchCsrfToken();
    if (token) {
      config.headers = config.headers || {};
      config.headers['X-CSRF-Token'] = token;
    }
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const originalConfig = error?.config;
    const errorCode = error?.response?.data?.error?.code;

    // Refresh CSRF token once if server regenerated/rotated session
    if (
      status === 403 &&
      errorCode === 'CSRF_INVALID' &&
      originalConfig &&
      !originalConfig._csrfRetried
    ) {
      originalConfig._csrfRetried = true;
      const freshToken = await fetchCsrfToken({ forceRefresh: true });
      if (freshToken) {
        originalConfig.headers['X-CSRF-Token'] = freshToken;
        return apiClient(originalConfig);
      }
    }

    // Handle expired or invalidated server-side session
    const requestUrl = originalConfig?.url || '';
    const isAuthProbe =
      requestUrl.includes('/auth/me') ||
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/signup');

    if (status === 401 && !isAuthProbe && typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }

    return Promise.reject(error);
  }
);

export async function extractApiError(err, fallbackMessage = 'Request failed') {
  const data = err?.response?.data;

  // Handle JSON errors wrapped inside Blob responses (e.g. /view or /download 403)
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return {
        status: err?.response?.status ?? 500,
        code: parsed?.error?.code ?? 'REQUEST_FAILED',
        message: parsed?.error?.message ?? fallbackMessage,
        details: parsed?.error?.details ?? null,
      };
    } catch {
      return {
        status: err?.response?.status ?? 500,
        code: 'REQUEST_FAILED',
        message: fallbackMessage,
        details: null,
      };
    }
  }

  const errObj = data?.error;
  if (errObj) {
    return {
      status: err?.response?.status ?? 500,
      code: errObj.code ?? 'REQUEST_FAILED',
      message: errObj.message ?? fallbackMessage,
      details: errObj.details ?? null,
    };
  }

  return {
    status: err?.response?.status ?? 0,
    code: 'NETWORK_ERROR',
    message: err?.message || fallbackMessage,
    details: null,
  };
}
