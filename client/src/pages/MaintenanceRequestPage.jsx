import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Wrench, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';

export default function MaintenanceRequestPage() {
  const { lang, t, user } = useApp();
  const [searchParams] = useSearchParams();
  const [governorates, setGovernorates] = useState([]);
  const [centers, setCenters] = useState([]);
  const [cars, setCars] = useState([]);
  const [form, setForm] = useState({
    customer_car_id: '',
    vehicle_label: '',
    governorate: searchParams.get('gov') || 'Cairo',
    preferred_service_center_id: searchParams.get('center_id') || '',
    service_type: 'periodic_maintenance',
    preferred_date: '',
    description: '',
  });
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/meta/governorates').then((d) => setGovernorates(d.governorates || [])).catch(() => {});
    apiRequest('/service-centers').then((d) => setCenters(d.centers || [])).catch(() => {});
    if (user) {
      apiRequest('/maintenance/my-cars').then((d) => setCars(d.cars || [])).catch(() => {});
    }
  }, [user]);

  const handleSelectCar = (id) => {
    const c = cars.find((x) => String(x.id) === String(id));
    if (c) {
      const lbl = `${c.brand_name_en || c.custom_make || ''} ${c.model_name_en || c.custom_model || ''} ${c.year || ''}`.trim();
      setForm({ ...form, customer_car_id: id, vehicle_label: lbl });
    } else {
      setForm({ ...form, customer_car_id: '' });
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/maintenance/requests', { method: 'POST', body: form });
      setDone(true);
    } catch (err) {
      setError(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  if (!user) {
    return (
      <div className="empty-state stack-md" style={{ maxWidth: 520, marginInline: 'auto' }}>
        <Wrench size={32} style={{ marginInline: 'auto', color: 'var(--primary)' }} />
        <h2>{t('requestTitle')}</h2>
        <p className="muted">{t('loginRequiredNote')}</p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link to="/login" className="btn btn-primary">{t('navLogin')}</Link>
          <Link to="/register" className="btn btn-outline">{t('navRegister')}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 740, marginInline: 'auto' }}>
      <div className="page-header">
        <div>
          <h1>{t('requestTitle')}</h1>
          <p className="muted">{t('requestSubtitle')}</p>
        </div>
      </div>

      {done ? (
        <div className="card stack-md" style={{ textAlign: 'center', padding: 34 }}>
          <CheckCircle2 size={36} style={{ marginInline: 'auto', color: 'var(--green)' }} />
          <h3>{t('requestSuccess')}</h3>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link to="/dashboard/customer?tab=requests" className="btn btn-primary">{t('dashCustomer')}</Link>
            <button type="button" className="btn btn-outline" onClick={() => setDone(false)}>{t('navRequest')}</button>
          </div>
        </div>
      ) : (
        <form className="card stack-md" onSubmit={handleSubmit}>
          {cars.length > 0 && (
            <div className="field">
              <label className="label">{t('selectSavedCar')}</label>
              <select className="select" value={form.customer_car_id} onChange={(e) => handleSelectCar(e.target.value)}>
                <option value="">—</option>
                {cars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.brand_name_en || c.custom_make} {c.model_name_en || c.custom_model} {c.year || ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field">
            <label className="label">{t('vehicleLabelInput')}</label>
            <input className="input" required placeholder="Toyota Corolla 2022" value={form.vehicle_label} onChange={(e) => setForm({ ...form, vehicle_label: e.target.value })} />
          </div>

          <div className="grid-2">
            <div className="field">
              <label className="label">{t('governorate')}</label>
              <select className="select" value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })}>
                {governorates.map((g) => <option key={g.key} value={g.key}>{lang === 'ar' ? g.ar : g.en}</option>)}
              </select>
            </div>
            <div className="field">
              <label className="label">{t('serviceType')}</label>
              <select className="select" value={form.service_type} onChange={(e) => setForm({ ...form, service_type: e.target.value })}>
                <option value="periodic_maintenance">{lang === 'ar' ? 'صيانة دورية' : 'Periodic Maintenance'}</option>
                <option value="diagnostics">{lang === 'ar' ? 'فحص وكشف أعطال' : 'Diagnostics'}</option>
                <option value="brakes">{lang === 'ar' ? 'فرامل' : 'Brakes'}</option>
                <option value="suspension">{lang === 'ar' ? 'عفشة وتوجيه' : 'Suspension & Steering'}</option>
                <option value="engine">{lang === 'ar' ? 'موتور وتبريد' : 'Engine & Cooling'}</option>
                <option value="electrical">{lang === 'ar' ? 'كهرباء وتكييف' : 'Electrical & A/C'}</option>
                <option value="body">{lang === 'ar' ? 'سمكرة ودهان' : 'Body & Paint'}</option>
              </select>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label className="label">{t('preferredCenter')}</label>
              <select className="select" value={form.preferred_service_center_id} onChange={(e) => setForm({ ...form, preferred_service_center_id: e.target.value })}>
                <option value="">{lang === 'ar' ? 'إرسال لكل المراكز الموثقة بالمحافظة' : 'Broadcast to verified centers in governorate'}</option>
                {centers.map((c) => <option key={c.id} value={c.id}>{lang === 'ar' ? c.name_ar : c.name_en} ({c.governorate})</option>)}
              </select>
            </div>
            <div className="field">
              <label className="label">{t('preferredDate')}</label>
              <input type="date" className="input" value={form.preferred_date} onChange={(e) => setForm({ ...form, preferred_date: e.target.value })} />
            </div>
          </div>

          <div className="field">
            <label className="label">{t('problemDesc')}</label>
            <textarea className="textarea" required value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>

          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="btn btn-primary">{t('submitRequestBtn')}</button>
        </form>
      )}
    </div>
  );
}
