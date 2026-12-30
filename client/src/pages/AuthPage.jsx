import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';
import LocationPicker from '../components/LocationPicker';

export default function AuthPage({ mode = 'login' }) {
  const { lang, t, loginSuccess } = useApp();
  const navigate = useNavigate();
  const [governorates, setGovernorates] = useState([]);
  const [form, setForm] = useState({
    email: '', password: '', full_name: '', phone: '', role: 'customer',
    business_name_en: '', business_name_ar: '', governorate: 'Cairo', city: '', address_en: '', address_ar: '',
    latitude: '', longitude: '',
    commercial_reg_no: '', tax_card_no: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest('/meta/governorates').then((d) => setGovernorates(d.governorates || [])).catch(() => {});
  }, []);

  const redirectForRole = (role) => {
    if (role === 'admin') return navigate('/dashboard/admin');
    if (role === 'supplier') return navigate('/dashboard/supplier');
    if (role === 'service_center') return navigate('/dashboard/service-center');
    return navigate('/dashboard/customer');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const data = await apiRequest(endpoint, { method: 'POST', body: mode === 'login' ? { email: form.email, password: form.password } : form });
      loginSuccess(data);
      redirectForRole(data.user.role);
    } catch (err) {
      setError(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    } finally {
      setLoading(false);
    }
  };

  const isBusiness = mode === 'register' && (form.role === 'supplier' || form.role === 'service_center');

  return (
    <div style={{ maxWidth: 500, marginInline: 'auto', paddingBlock: 12 }}>
      <div className="card stack-md">
        <div>
          <h2>{mode === 'login' ? t('loginTitle') : t('registerTitle')}</h2>
          <p className="small muted" style={{ marginTop: 4 }}>{t('appTagline')}</p>
        </div>

        <form className="stack-sm" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <>
              <div className="field">
                <label className="label">{t('accountType')}</label>
                <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="customer">{t('roleCustomer')}</option>
                  <option value="service_center">{t('roleCenter')}</option>
                  <option value="supplier">{t('roleSupplier')}</option>
                </select>
              </div>
              <div className="field">
                <label className="label">{t('fullName')}</label>
                <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">{t('phone')}</label>
                <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </>
          )}

          <div className="field">
            <label className="label">{t('email')}</label>
            <input id="auth-email" type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="field">
            <label className="label">{t('password')}</label>
            <input id="auth-password" type="password" className="input" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>

          {isBusiness && (
            <div className="stack-sm" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
              <div className="alert alert-info small">{t('pendingNotice')}</div>
              <div className="field">
                <label className="label">{t('businessNameEn')}</label>
                <input className="input" required value={form.business_name_en} onChange={(e) => setForm({ ...form, business_name_en: e.target.value })} />
              </div>
              <div className="field">
                <label className="label">{t('businessNameAr')}</label>
                <input className="input" value={form.business_name_ar} onChange={(e) => setForm({ ...form, business_name_ar: e.target.value })} />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label className="label">{t('governorate')}</label>
                  <select className="select" value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })}>
                    {governorates.map((g) => <option key={g.key} value={g.key}>{lang === 'ar' ? g.ar : g.en}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label">{t('city')}</label>
                  <input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
                </div>
              </div>
              <div className="field">
                <label className="label">{t('address')}</label>
                <input className="input" value={form.address_en} onChange={(e) => setForm({ ...form, address_en: e.target.value })} />
              </div>
              {form.role === 'supplier' && (
                <div className="grid-2">
                  <div className="field">
                    <label className="label">{t('commercialReg')}</label>
                    <input className="input" value={form.commercial_reg_no} onChange={(e) => setForm({ ...form, commercial_reg_no: e.target.value })} />
                  </div>
                  <div className="field">
                    <label className="label">{t('taxCard')}</label>
                    <input className="input" value={form.tax_card_no} onChange={(e) => setForm({ ...form, tax_card_no: e.target.value })} />
                  </div>
                </div>
              )}
              <LocationPicker
                compact
                height={200}
                latitude={form.latitude}
                longitude={form.longitude}
                onChange={({ latitude, longitude }) => setForm((prev) => ({ ...prev, latitude, longitude }))}
                lang={lang}
                t={t}
              />
            </div>
          )}

          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="btn btn-primary" disabled={loading} id="auth-submit-btn">
            {loading ? t('loading') : mode === 'login' ? t('navLogin') : t('navRegister')}
          </button>
        </form>

        <div className="small muted" style={{ textAlign: 'center' }}>
          {mode === 'login' ? (
            <Link to="/register" style={{ color: 'var(--primary)', fontWeight: 600 }}>{t('navRegister')}</Link>
          ) : (
            <Link to="/login" style={{ color: 'var(--primary)', fontWeight: 600 }}>{t('navLogin')}</Link>
          )}
        </div>
      </div>
    </div>
  );
}
