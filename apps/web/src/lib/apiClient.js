const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1';

let inMemoryAccessToken = null;
let inMemoryGuestToken = null;
let refreshPromise = null;
let guestTokenPromise = null;
let authHandlers = {
  onTokenRefreshed: null,
  onSessionCleared: null,
};

const SKIP_REFRESH_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/verify-email',
  '/auth/resend-verification',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/refresh',
  '/auth/logout',
  '/guest-sessions',
]);

export function setInMemoryAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getInMemoryAccessToken() {
  return inMemoryAccessToken;
}

export function setInMemoryGuestToken(token) {
  inMemoryGuestToken = token || null;
}

export function getInMemoryGuestToken() {
  return inMemoryGuestToken;
}

export function clearInMemoryGuestToken() {
  inMemoryGuestToken = null;
}

export function registerAuthHandlers(handlers = {}) {
  authHandlers = {
    onTokenRefreshed: handlers.onTokenRefreshed || null,
    onSessionCleared: handlers.onSessionCleared || null,
  };
}

async function fetchResponse(url, options) {
  try {
    return await fetch(url, options);
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw new DOMException('Yêu cầu quá thời gian chờ. Vui lòng thử lại.', 'TimeoutError');
    }
    if (error instanceof TypeError) {
      throw new TypeError('Không thể kết nối đến máy chủ. Vui lòng thử lại.', { cause: error });
    }
    throw error;
  }
}

async function parseErrorResponse(response, preParsedData = undefined) {
  const data = preParsedData === undefined ? await response.json().catch(() => null) : preParsedData;
  const message = response.status >= 500
    ? 'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.'
    : data?.error?.message || 'Yêu cầu thất bại';
  const err = new Error(message);
  err.status = response.status;
  err.code = data?.error?.code;
  err.details = data?.error?.details;
  const requestId = data?.error?.requestId || response.headers?.get?.('x-request-id');
  if (requestId) {
    err.requestId = requestId;
  }
  const retryAfterHeader = response.headers?.get?.('retry-after');
  if (retryAfterHeader !== null && retryAfterHeader !== undefined && retryAfterHeader !== '') {
    const parsedRetryAfter = Number(retryAfterHeader);
    err.retryAfter = Number.isFinite(parsedRetryAfter) ? parsedRetryAfter : retryAfterHeader;
  }
  return err;
}

/**
 * Yêu cầu Guest token tạm thời (chỉ lưu RAM) khi khách chưa đăng nhập muốn giữ ghế.
 */
export async function createGuestSession() {
  if (!guestTokenPromise) {
    guestTokenPromise = (async () => {
      const response = await fetchResponse(`${API_BASE_URL}/guest-sessions`, {
        method: 'POST',
        credentials: 'include',
        signal: AbortSignal.timeout(12000),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw await parseErrorResponse(response, data);
      }

      const token = data?.data?.guestToken || null;
      inMemoryGuestToken = token;
      return data?.data || null;
    })().finally(() => {
      guestTokenPromise = null;
    });
  }

  return guestTokenPromise;
}

/**
 * Gọi POST /auth/refresh với deduplication để tránh gọi trùng khi nhiều request 401 cùng lúc.
 */
export async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const response = await fetchResponse(`${API_BASE_URL}/auth/refresh`, {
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
  const {
    skipAuthRefresh = false,
    omitAuth = false,
    includeGuestToken = false,
    _retried = false,
    ...fetchOptions
  } = options;
  const headers = new Headers(fetchOptions.headers || {});

  if (!headers.has('Content-Type') && fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!omitAuth && inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  if ((includeGuestToken || (!omitAuth && !inMemoryAccessToken)) && inMemoryGuestToken && !headers.has('X-Guest-Token')) {
    headers.set('X-Guest-Token', inMemoryGuestToken);
  }

  const response = await fetchResponse(`${API_BASE_URL}${path}`, {
    ...fetchOptions,
    headers,
    credentials: 'include',
  });

  if (response.status === 401) {
    const errorBody = await response.clone().json().catch(() => null);
    const errorCode = errorBody?.error?.code || '';
    const isNonRefreshable401 =
      errorCode.startsWith('GUEST_TOKEN_') || errorCode === 'INVALID_CREDENTIALS';

    if (!omitAuth && !isNonRefreshable401 && !_retried && !skipAuthRefresh && !SKIP_REFRESH_PATHS.has(path)) {
      try {
        await refreshAccessToken();
        return apiFetch(path, { ...options, _retried: true });
      } catch {
        throw await parseErrorResponse(response, errorBody);
      }
    }

    throw await parseErrorResponse(response, errorBody);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw await parseErrorResponse(response, data);
  }
  return data;
}
