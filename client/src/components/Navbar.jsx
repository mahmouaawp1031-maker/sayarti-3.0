import React from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { Globe, Sun, Moon, Monitor, LogOut, UserCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function Navbar() {
  const { lang, setLang, themePref, setThemePref, resolvedTheme, user, logout, t, dashboardPath } = useApp();
  const navigate = useNavigate();

  const cycleTheme = () => {
    if (themePref === 'light') setThemePref('dark');
    else if (themePref === 'dark') setThemePref('system');
    else setThemePref('light');
  };

  const ThemeIcon = themePref === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;
  const themeLabel = themePref === 'system' ? t('themeSystem') : themePref === 'dark' ? t('themeDark') : t('themeLight');

  return (
    <header className="navbar no-print">
      <div className="navbar-inner">
        <Link to="/" className="brand-mark" id="nav-brand-logo">
          <img src="/favicon.svg" alt="Sayarti 3.0" width="34" height="34" className="brand-icon-box" />
          <span>{t('appName')}</span>
        </Link>

        <nav className="nav-links" aria-label="Main navigation">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-home">{t('navHome')}</NavLink>
          <NavLink to="/vehicles" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-vehicles">{t('navVehicles')}</NavLink>
          <NavLink to="/parts" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-parts">{t('navParts')}</NavLink>
          <NavLink to="/service-centers" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-centers">{t('navCenters')}</NavLink>
          <NavLink to="/diagnosis" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-diagnosis">{t('navDiagnosis')}</NavLink>
          <NavLink to="/maintenance/request" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} id="nav-request">{t('navRequest')}</NavLink>
        </nav>

        <div className="nav-actions">
          <button
            type="button"
            className="icon-btn"
            id="lang-switcher"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            aria-label="Switch language"
          >
            <Globe size={16} />
            <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            id="theme-switcher"
            onClick={cycleTheme}
            title={themeLabel}
            aria-label="Switch theme"
          >
            <ThemeIcon size={16} />
            <span className="desktop-only">{themeLabel}</span>
          </button>

          {user ? (
            <>
              <Link to={dashboardPath} className="btn btn-primary btn-sm" id="nav-dashboard-btn">
                <UserCircle size={16} />
                <span className="desktop-only">{t('navDashboard')}</span>
              </Link>
              <button
                type="button"
                className="icon-btn"
                id="nav-logout-btn"
                onClick={() => { logout(); navigate('/'); }}
                title={t('navLogout')}
                aria-label={t('navLogout')}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm" id="nav-login-btn">
              {t('navLogin')}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
