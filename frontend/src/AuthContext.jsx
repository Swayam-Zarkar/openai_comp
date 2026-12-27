import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('kb_token') || '');
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('kb_user') || 'null');
    } catch {
      return null;
    }
  });
  const [ready, setReady] = useState(!token);

  useEffect(() => {
    if (!token) {
      setReady(true);
      return;
    }
    api('/api/auth/me', { token })
      .then((data) => {
        setUser(data.user);
        localStorage.setItem('kb_user', JSON.stringify(data.user));
      })
      .catch(() => {
        setToken('');
        setUser(null);
        localStorage.removeItem('kb_token');
        localStorage.removeItem('kb_user');
      })
      .finally(() => setReady(true));
  }, [token]);

  const value = useMemo(
    () => ({
      token,
      user,
      ready,
      login(nextToken, nextUser) {
        setToken(nextToken);
        setUser(nextUser);
        localStorage.setItem('kb_token', nextToken);
        localStorage.setItem('kb_user', JSON.stringify(nextUser));
      },
      logout() {
        setToken('');
        setUser(null);
        localStorage.removeItem('kb_token');
        localStorage.removeItem('kb_user');
      },
    }),
    [token, user, ready]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}
