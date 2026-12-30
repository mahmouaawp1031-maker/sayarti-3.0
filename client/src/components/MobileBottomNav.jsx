import React from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Car, PackageSearch, MapPin, UserCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export default function MobileBottomNav() {
  const { t, dashboardPath } = useApp();
  return (
    <nav className="mobile-bottom-nav no-print" aria-label="Mobile navigation">
      <NavLink to="/" end className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
        <Home size={19} />
        <span>{t('navHome')}</span>
      </NavLink>
      <NavLink to="/vehicles" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
        <Car size={19} />
        <span>{t('navVehicles')}</span>
      </NavLink>
      <NavLink to="/parts" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
        <PackageSearch size={19} />
        <span>{t('navParts')}</span>
      </NavLink>
      <NavLink to="/service-centers" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
        <MapPin size={19} />
        <span>{t('navCenters')}</span>
      </NavLink>
      <NavLink to={dashboardPath} className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
        <UserCircle size={19} />
        <span>{t('navDashboard')}</span>
      </NavLink>
    </nav>
  );
}
