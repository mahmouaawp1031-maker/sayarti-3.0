import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import MobileBottomNav from './components/MobileBottomNav';
import { useApp } from './context/AppContext';

import HomePage from './pages/HomePage';
import VehiclesPage from './pages/VehiclesPage';
import PartsPage from './pages/PartsPage';
import ServiceCentersPage from './pages/ServiceCentersPage';
import DiagnosisPage from './pages/DiagnosisPage';
import MaintenanceRequestPage from './pages/MaintenanceRequestPage';
import AuthPage from './pages/AuthPage';
import CustomerDashboard from './pages/CustomerDashboard';
import ServiceCenterDashboard from './pages/ServiceCenterDashboard';
import SupplierDashboard from './pages/SupplierDashboard';
import AdminDashboard from './pages/AdminDashboard';

function ProtectedRoute({ roles, children }) {
  const { user, authLoading } = useApp();
  if (authLoading) return <div style={{ padding: 48, textAlign: 'center' }}><span className="spinner" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { t } = useApp();
  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/vehicles" element={<VehiclesPage />} />
          <Route path="/parts" element={<PartsPage />} />
          <Route path="/service-centers" element={<ServiceCentersPage />} />
          <Route path="/diagnosis" element={<DiagnosisPage />} />
          <Route path="/maintenance/request" element={<MaintenanceRequestPage />} />
          <Route path="/login" element={<AuthPage mode="login" />} />
          <Route path="/register" element={<AuthPage mode="register" />} />
          <Route path="/dashboard/customer" element={<ProtectedRoute roles={['customer', 'admin']}><CustomerDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/service-center" element={<ProtectedRoute roles={['service_center', 'admin']}><ServiceCenterDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/supplier" element={<ProtectedRoute roles={['supplier', 'admin']}><SupplierDashboard /></ProtectedRoute>} />
          <Route path="/dashboard/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer no-print">
        <div style={{ maxWidth: 'var(--container-max)', marginInline: 'auto', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <span>{t('footerNote')}</span>
          <span className="mono">Sayarti 3.0</span>
        </div>
      </footer>
      <MobileBottomNav />
    </div>
  );
}
