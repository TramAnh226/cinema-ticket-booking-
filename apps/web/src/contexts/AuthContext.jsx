import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { setInMemoryAccessToken } from '@/lib/apiClient';

const AuthContext = createContext(null);

/**
 * Lưu Access Token JWT (hạn 15 phút) chỉ trong bộ nhớ RAM.
 * Không lưu vào localStorage hay sessionStorage theo đúng yêu cầu mục 3.1.
 */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);

  const setSession = useCallback((nextUser, nextToken) => {
    setUser(nextUser);
    setAccessToken(nextToken);
    setInMemoryAccessToken(nextToken);
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    setInMemoryAccessToken(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isAuthenticated: Boolean(user && accessToken),
      setSession,
      clearSession,
    }),
    [user, accessToken, setSession, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
