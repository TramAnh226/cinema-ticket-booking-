const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

let inMemoryAccessToken = null;
let refreshPromise = null;
let authHandlers = {
  onTokenRefreshed: null,
  onSessionCleared: null,
};

const SKIP_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/refresh',
  '/auth/logout',
]);

export function setInMemoryAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getInMemoryAccessToken() {
  return inMemoryAccessToken;
}

export function registerAuthHandlers(handlers = {}) {
  authHandlers = {
    onTokenRefreshed: handlers.onTokenRefreshed || null,
    onSessionCleared: handlers.onSessionCleared || null,
  };
}

async function parseErrorResponse(response) {
  const data = await response.json().catch(() => null);
  const err = new Error(data?.error?.message || 'Yêu cầu thất bại');
  err.status = response.status;
  err.code = data?.error?.code;
  err.details = data?.error?.details;
  return err;
}

/**
 * Gọi POST /auth/refresh với deduplication để tránh gọi trùng khi nhiều request 401 cùng lúc.
 */
export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        inMemoryAccessToken = null;
        authHandlers.onSessionCleared?.();
        throw await parseErrorResponse(response);
      }

      const data = await response.json();
      inMemoryAccessToken = data?.accessToken || null;
      if (inMemoryAccessToken) {
        authHandlers.onTokenRefreshed?.(data);
      }
      return data;
    })().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

export async function apiFetch(path, options = {}) {
  const { skipAuthRefresh = false, _retried = false, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});

  if (!headers.has('Content-Type') && fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    headers,
    credentials: 'include',
  });

  if (
    response.status === 401 &&
    !_retried &&
    !skipAuthRefresh &&
    !SKIP_REFRESH_PATHS.has(path)
  ) {
    try {
      await refreshAccessToken();
      return apiFetch(path, { ...options, _retried: true });
    } catch {
      throw await parseErrorResponse(response);
    }
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const err = new Error(data?.error?.message || 'Yêu cầu thất bại');
    err.status = response.status;
    err.code = data?.error?.code;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}
