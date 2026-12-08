import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  apiClient,
  clearCsrfToken,
  setCsrfToken,
  setUnauthorizedHandler,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState(null);

  const clearSessionState = useCallback((notice = null) => {
    setUser(null);
    clearCsrfToken();
    if (notice) {
      setSessionNotice(notice);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSessionState('Your session has expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiClient.get('/auth/me');
      setUser(res.data?.user ?? null);
      return res.data?.user ?? null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async ({ email, password }) => {
    const res = await apiClient.post('/auth/login', { email, password });
    setCsrfToken(res.data?.csrfToken);
    setSessionNotice(null);
    setUser(res.data?.user ?? null);
    return res.data?.user;
  }, []);

  const signup = useCallback(async ({ fullName, email, password }) => {
    const res = await apiClient.post('/auth/signup', {
      fullName,
      email,
      password,
    });
    setCsrfToken(res.data?.csrfToken);
    setSessionNotice(null);
    setUser(res.data?.user ?? null);
    return res.data?.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearSessionState(null);
    }
  }, [clearSessionState]);

  const dismissSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      sessionNotice,
      dismissSessionNotice,
      login,
      signup,
      logout,
      refreshUser,
      clearSessionState,
    }),
    [
      user,
      loading,
      sessionNotice,
      dismissSessionNotice,
      login,
      signup,
      logout,
      refreshUser,
      clearSessionState,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
