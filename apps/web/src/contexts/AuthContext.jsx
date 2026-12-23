import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  apiFetch,
  refreshAccessToken,
  registerAuthHandlers,
  setInMemoryAccessToken,
} from '@/lib/apiClient';

const AuthContext = createContext(null);

function parseJwtExpirationMs(token) {
  try {
    const [, payloadB64] = String(token).split('.');
    if (!payloadB64) return null;
    const normalized = payloadB64.replaceAll('-', '+').replaceAll('_', '/');
    const json = JSON.parse(atob(normalized));
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Lưu Access Token JWT (hạn 15 phút) chỉ trong bộ nhớ RAM.
 * Không lưu vào localStorage hay sessionStorage theo đúng yêu cầu mục 3.1.
 */
export function AuthProvider({ children, skipInitialRefresh = false }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [isInitializing, setIsInitializing] = useState(!skipInitialRefresh);

  const setSession = useCallback((nextUser, nextToken) => {
    setUser(nextUser || null);
    setAccessToken(nextToken || null);
    setInMemoryAccessToken(nextToken || null);
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    setInMemoryAccessToken(null);
  }, []);

  useEffect(() => {
    registerAuthHandlers({
      onTokenRefreshed: (data) => {
        setUser(data?.user || null);
        setAccessToken(data?.accessToken || null);
      },
      onSessionCleared: () => {
        setUser(null);
        setAccessToken(null);
      },
    });
    return () => registerAuthHandlers({});
  }, []);

  useEffect(() => {
    if (skipInitialRefresh) return undefined;
    let active = true;

    refreshAccessToken()
      .then((data) => {
        if (active && data?.accessToken) {
          setSession(data.user, data.accessToken);
        }
      })
      .catch(() => {
        if (active) {
          clearSession();
        }
      })
      .finally(() => {
        if (active) {
          setIsInitializing(false);
        }
      });

    return () => {
      active = false;
    };
  }, [skipInitialRefresh, setSession, clearSession]);

  // Chủ động làm mới access token trước khi hết hạn 60 giây
  useEffect(() => {
    if (!accessToken) return undefined;
    const expMs = parseJwtExpirationMs(accessToken);
    if (!expMs) return undefined;

    const delayMs = Math.max(5_000, expMs - Date.now() - 60_000);
    const timer = window.setTimeout(() => {
      refreshAccessToken().catch(() => {
        clearSession();
      });
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [accessToken, clearSession]);

  const login = useCallback(
    async (credentials) => {
      const data = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
        skipAuthRefresh: true,
      });
      setSession(data.user, data.accessToken);
      return data;
    },
    [setSession],
  );

  const registerAccount = useCallback(async (payload) => {
    return apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  }, []);

  const verifyEmail = useCallback(async (token) => {
    return apiFetch('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuthRefresh: true,
    });
  }, []);

  const resendVerification = useCallback(async (email) => {
    return apiFetch('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRefresh: true,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    const data = await refreshAccessToken();
    setSession(data.user, data.accessToken);
    return data;
  }, [setSession]);

  const updateProfile = useCallback(async (payload) => {
    const data = await apiFetch('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    if (data?.user) {
      setUser(data.user);
    }
    return data;
  }, []);

  const changePassword = useCallback(
    async (payload) => {
      const data = await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      clearSession();
      return data;
    },
    [clearSession],
  );

  const forgotPassword = useCallback(async (email) => {
    return apiFetch('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      skipAuthRefresh: true,
    });
  }, []);

  const resetPassword = useCallback(async (payload) => {
    return apiFetch('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        skipAuthRefresh: true,
      });
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      isInitializing,
      setSession,
      clearSession,
      login,
      registerAccount,
      verifyEmail,
      resendVerification,
      refreshSession,
      updateProfile,
      changePassword,
      forgotPassword,
      resetPassword,
      logout,
    }),
    [
      user,
      accessToken,
      isInitializing,
      setSession,
      clearSession,
      login,
      registerAccount,
      verifyEmail,
      resendVerification,
      refreshSession,
      updateProfile,
      changePassword,
      forgotPassword,
      resetPassword,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useOptionalAuth() {
  return useContext(AuthContext);
}
