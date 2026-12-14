import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('sb_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('sb_token');
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get('/api/profile')
      .then((u) => {
        setUser(u);
        localStorage.setItem('sb_user', JSON.stringify(u));
      })
      .catch(() => {
        localStorage.removeItem('sb_token');
        localStorage.removeItem('sb_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await api.post('/api/auth/login', { email, password });
    localStorage.setItem('sb_token', res.token);
    localStorage.setItem('sb_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const register = async (name, email, password, confirm_password) => {
    const res = await api.post('/api/auth/register', { name, email, password, confirm_password });
    localStorage.setItem('sb_token', res.token);
    localStorage.setItem('sb_user', JSON.stringify(res.user));
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout', {});
    } catch {}
    localStorage.removeItem('sb_token');
    localStorage.removeItem('sb_user');
    setUser(null);
  };

  const refreshUser = async () => {
    const u = await api.get('/api/profile');
    setUser(u);
    localStorage.setItem('sb_user', JSON.stringify(u));
    return u;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
