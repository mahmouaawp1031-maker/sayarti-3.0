import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import translations from '../i18n/translations';
import { apiRequest, getStoredToken, setStoredToken } from '../api/client';

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem('sayarti_lang') || 'ar');
  const [themePref, setThemePrefState] = useState(() => localStorage.getItem('sayarti_theme') || 'system');
  const [resolvedTheme, setResolvedTheme] = useState('light');
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(getStoredToken()));

  // Apply RTL/LTR and language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('sayarti_lang', lang);
  }, [lang]);

  // Apply Dark / Light / System theme
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = themePref === 'dark' || (themePref === 'system' && mq.matches);
      const next = dark ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      setResolvedTheme(next);
    };
    apply();
    localStorage.setItem('sayarti_theme', themePref);
    if (themePref === 'system') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [themePref]);

  const refreshMe = useCallback(async () => {
    if (!getStoredToken()) {
      setUser(null);
      setAuthLoading(false);
      return;
    }
    try {
      const res = await apiRequest('/auth/me');
      setUser(res.user);
    } catch {
      setStoredToken('');
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const setLang = async (nextLang) => {
    setLangState(nextLang);
    if (user) {
      try { await apiRequest('/auth/preferences', { method: 'PATCH', body: { preferred_lang: nextLang } }); } catch {}
    }
  };

  const setThemePref = async (nextTheme) => {
    setThemePrefState(nextTheme);
    if (user) {
      try { await apiRequest('/auth/preferences', { method: 'PATCH', body: { preferred_theme: nextTheme } }); } catch {}
    }
  };

  const loginSuccess = ({ token, user: loggedUser }) => {
    setStoredToken(token);
    setUser(loggedUser);
    if (loggedUser.preferred_lang) setLangState(loggedUser.preferred_lang);
    if (loggedUser.preferred_theme) setThemePrefState(loggedUser.preferred_theme);
  };

  const logout = () => {
    setStoredToken('');
    setUser(null);
  };

  const t = useCallback((key) => translations[lang]?.[key] || translations.en[key] || key, [lang]);

  const dashboardPath = user
    ? user.role === 'admin'
      ? '/dashboard/admin'
      : user.role === 'supplier'
      ? '/dashboard/supplier'
      : user.role === 'service_center'
      ? '/dashboard/service-center'
      : '/dashboard/customer'
    : '/login';

  return (
    <AppContext.Provider
      value={{
        lang, setLang, themePref, setThemePref, resolvedTheme,
        user, authLoading, loginSuccess, logout, refreshMe, t, dashboardPath,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
