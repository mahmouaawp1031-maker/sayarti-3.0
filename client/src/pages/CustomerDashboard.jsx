import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CarFront, Trash2, Printer, Bell, Check, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';

export default function CustomerDashboard() {
  const { lang, t, user } = useApp();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') || 'cars');
  const [cars, setCars] = useState([]);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [requests, setRequests] = useState([]);
  const [saved, setSaved] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [history, setHistory] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [msg, setMsg] = useState('');

  const [carForm, setCarForm] = useState({ brand_id: '', model_id: '', year: '', plate_number: '', vin: '', current_mileage_km: '' });

  const loadAll = async () => {
    const [c, r, s, inq, h, inv, n] = await Promise.all([
      apiRequest('/maintenance/my-cars').catch(() => ({ cars: [] })),
      apiRequest('/maintenance/requests').catch(() => ({ requests: [] })),
      apiRequest('/parts/saved').catch(() => ({ saved: [] })),
      apiRequest('/inquiries').catch(() => ({ inquiries: [] })),
      apiRequest('/maintenance/history').catch(() => ({ history: [] })),
      apiRequest('/maintenance/invoices').catch(() => ({ invoices: [] })),
      apiRequest('/maintenance/notifications').catch(() => ({ notifications: [] })),
    ]);
    setCars(c.cars || []);
    setRequests(r.requests || []);
    setSaved(s.saved || []);
    setInquiries(inq.inquiries || []);
    setHistory(h.history || []);
    setInvoices(inv.invoices || []);
    setNotifications(n.notifications || []);
  };

  useEffect(() => {
    loadAll();
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!carForm.brand_id) { setModels([]); return; }
    apiRequest(`/vehicles/models?brand_id=${carForm.brand_id}`).then((d) => setModels(d.models || [])).catch(() => {});
  }, [carForm.brand_id]);

  const addCar = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/maintenance/my-cars', { method: 'POST', body: carForm });
      setCarForm({ brand_id: '', model_id: '', year: '', plate_number: '', vin: '', current_mileage_km: '' });
      setMsg(t('save') + ' ✓');
      loadAll();
    } catch (err) { setMsg(err.message); }
  };

  const deleteCar = async (id) => {
    await apiRequest(`/maintenance/my-cars/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const removeSaved = async (partId) => {
    await apiRequest(`/parts/saved/${partId}`, { method: 'DELETE' });
    loadAll();
  };

  const respondQuote = async (quoteId, decision) => {
    await apiRequest(`/maintenance/quotations/${quoteId}/respond`, { method: 'POST', body: { decision } });
    loadAll();
  };

  const respondExtraCost = async (updateId, decision) => {
    await apiRequest(`/maintenance/updates/${updateId}/approve-cost`, { method: 'POST', body: { decision } });
    loadAll();
  };

  const markRead = async (id) => {
    await apiRequest(`/maintenance/notifications/${id}/read`, { method: 'PATCH' });
    loadAll();
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="stack-lg">
      <div className="page-header no-print">
        <div>
          <h1>{t('dashCustomer')}</h1>
          <p className="muted">{user?.full_name} · {user?.email}</p>
        </div>
        <Link to="/maintenance/request" className="btn btn-primary btn-sm">{t('navRequest')}</Link>
      </div>

      {msg && <div className="alert alert-success no-print">{msg}</div>}

      <div className="tabs no-print">
        <button type="button" className={`tab-btn ${tab === 'cars' ? 'active' : ''}`} onClick={() => setTab('cars')}>{t('tabCars')} ({cars.length})</button>
        <button type="button" className={`tab-btn ${tab === 'requests' ? 'active' : ''}`} onClick={() => setTab('requests')}>{t('tabRequests')} ({requests.length})</button>
        <button type="button" className={`tab-btn ${tab === 'saved' ? 'active' : ''}`} onClick={() => setTab('saved')}>{t('tabSaved')} ({saved.length})</button>
        <button type="button" className={`tab-btn ${tab === 'inquiries' ? 'active' : ''}`} onClick={() => setTab('inquiries')}>{t('tabInquiries')} ({inquiries.length})</button>
        <button type="button" className={`tab-btn ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>{t('tabHistory')} ({history.length})</button>
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>{t('tabInvoices')} ({invoices.length})</button>
        <button type="button" className={`tab-btn ${tab === 'notifications' ? 'active' : ''}`} onClick={() => setTab('notifications')}>{t('tabNotifications')} {unreadCount > 0 ? `(${unreadCount})` : ''}</button>
      </div>

      {tab === 'cars' && (
        <div className="stack-md">
          <form className="card stack-sm" onSubmit={addCar}>
            <h3>{lang === 'ar' ? 'إضافة سيارة لحسابي' : 'Add a Car to My Garage'}</h3>
            <div className="filters-bar" style={{ marginBottom: 0 }}>
              <select className="select" required value={carForm.brand_id} onChange={(e) => setCarForm({ ...carForm, brand_id: e.target.value, model_id: '' })}>
                <option value="">{t('brand')}</option>
                {brands.map((b) => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en}</option>)}
              </select>
              <select className="select" value={carForm.model_id} onChange={(e) => setCarForm({ ...carForm, model_id: e.target.value })}>
                <option value="">{t('model')}</option>
                {models.map((m) => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}
              </select>
              <input type="number" className="input" placeholder={t('year')} value={carForm.year} onChange={(e) => setCarForm({ ...carForm, year: e.target.value })} />
              <input className="input" placeholder={lang === 'ar' ? 'رقم اللوحة' : 'Plate number'} value={carForm.plate_number} onChange={(e) => setCarForm({ ...carForm, plate_number: e.target.value })} />
              <input className="input mono" placeholder="VIN" value={carForm.vin} onChange={(e) => setCarForm({ ...carForm, vin: e.target.value })} />
              <input type="number" className="input" placeholder={t('mileageLabel')} value={carForm.current_mileage_km} onChange={(e) => setCarForm({ ...carForm, current_mileage_km: e.target.value })} />
              <button type="submit" className="btn btn-primary">{t('save')}</button>
            </div>
          </form>

          {cars.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
            <div className="grid-3">
              {cars.map((c) => (
                <div key={c.id} className="card stack-sm">
                  <div className="row-between">
                    <span className="row"><CarFront size={18} style={{ color: 'var(--primary)' }} /><strong>{lang === 'ar' ? `${c.brand_name_ar || ''} ${c.model_name_ar || ''}` : `${c.brand_name_en || ''} ${c.model_name_en || ''}`}</strong></span>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => deleteCar(c.id)}><Trash2 size={14} /></button>
                  </div>
                  <div className="small muted">{t('year')}: {c.year || '—'} · {c.plate_number || '—'}</div>
                  <div className="small muted mono">VIN: {c.vin || '—'} · {c.current_mileage_km ? `${c.current_mileage_km} km` : '—'}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'requests' && (
        <div className="stack-md">
          {requests.length === 0 ? <div className="empty-state">{t('noResults')}</div> : requests.map((r) => (
            <div key={r.id} className="card stack-sm">
              <div className="row-between">
                <h3>#{r.id} — {r.vehicle_label}</h3>
                <span className="badge badge-primary">{r.status}</span>
              </div>
              <div className="small muted">{r.service_type} · {r.governorate} · {formatDate(r.created_at, lang)}</div>
              <p className="small secondary">{r.description}</p>

              {r.quotations?.length > 0 && (
                <div className="stack-sm" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <strong>{lang === 'ar' ? 'عروض الأسعار المستلمة' : 'Received Quotations'}</strong>
                  {r.quotations.map((q) => (
                    <div key={q.id} className="spec-cell row-between">
                      <div>
                        <strong>{lang === 'ar' ? q.center_name_ar : q.center_name_en}</strong> — <span className="price-value">{formatEgp(q.total_cost_egp, lang)}</span>
                        <div className="small muted">{t('laborCost')}: {q.labor_cost_egp} · {t('partsCost')}: {q.parts_cost_egp} · {q.status}</div>
                      </div>
                      {q.status === 'pending' && (
                        <div className="row">
                          <button type="button" className="btn btn-success btn-sm" onClick={() => respondQuote(q.id, 'accept')}><Check size={14} /> {t('acceptQuote')}</button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => respondQuote(q.id, 'reject')}><X size={14} /> {t('rejectQuote')}</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {r.repair_updates?.length > 0 && (
                <div className="stack-sm" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  <strong>{lang === 'ar' ? 'تحديثات الإصلاح' : 'Repair Updates'}</strong>
                  {r.repair_updates.map((u) => (
                    <div key={u.id} className="spec-cell row-between">
                      <div>
                        <span className="badge badge-slate">{u.status_stage}</span> {lang === 'ar' ? (u.note_ar || u.note_en) : (u.note_en || u.note_ar)}
                        {u.additional_cost_egp > 0 && (
                          <div className="small" style={{ color: 'var(--amber)', fontWeight: 600, marginTop: 4 }}>
                            +{formatEgp(u.additional_cost_egp, lang)} — {u.additional_cost_reason} ({u.additional_cost_status})
                          </div>
                        )}
                      </div>
                      {u.additional_cost_status === 'pending' && (
                        <div className="row">
                          <button type="button" className="btn btn-success btn-sm" onClick={() => respondExtraCost(u.id, 'approve')}>{t('approveCost')}</button>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => respondExtraCost(u.id, 'reject')}>{t('rejectCost')}</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'saved' && (
        saved.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="grid-3">
            {saved.map((p) => (
              <div key={p.id} className="card stack-sm">
                <div className="row-between">
                  <strong className="mono small">{p.oem_number}</strong>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => removeSaved(p.id)}><Trash2 size={14} /></button>
                </div>
                <h3>{lang === 'ar' ? p.name_ar : p.name_en}</h3>
                {p.lowest_price_egp != null ? <span className="price-value">{formatEgp(p.lowest_price_egp, lang)}</span> : <span className="price-unavailable">{t('priceUnavailable')}</span>}
                <Link to={`/parts?q=${encodeURIComponent(p.oem_number || p.name_en)}`} className="btn btn-outline btn-sm">{t('viewDetails')}</Link>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'inquiries' && (
        inquiries.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-sm">
            {inquiries.map((inq) => (
              <div key={inq.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{lang === 'ar' ? inq.part_name_ar : inq.part_name_en} ({inq.oem_number})</strong>
                  <span className="badge badge-primary">{inq.status}</span>
                </div>
                <div className="small muted">{lang === 'ar' ? inq.supplier_name_ar : inq.supplier_name_en} · {inq.supplier_phone || '—'}</div>
                <p className="small">{inq.message}</p>
                {inq.supplier_reply && <div className="alert alert-success small">{inq.supplier_reply}</div>}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'history' && (
        history.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-sm">
            {history.map((h) => (
              <div key={h.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{h.service_center_name}</strong>
                  <span className="small muted">{h.service_date}</span>
                </div>
                <p className="small">{lang === 'ar' ? h.summary_ar : h.summary_en}</p>
                <div className="small price-value">{formatEgp(h.total_cost_egp, lang)}</div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'invoices' && (
        invoices.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-md">
            {invoices.map((inv) => (
              <div key={inv.id} className="card stack-sm">
                <div className="row-between">
                  <div>
                    <h3 className="mono">{inv.invoice_number}</h3>
                    <div className="small muted">{lang === 'ar' ? inv.center_name_ar : inv.center_name_en} · {inv.vehicle_label} · {formatDate(inv.issued_at, lang)}</div>
                  </div>
                  <button type="button" className="btn btn-outline btn-sm no-print" onClick={() => window.print()}><Printer size={14} /> {t('print')}</button>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <tbody>
                      {(inv.line_items || []).map((li, i) => (
                        <tr key={i}>
                          <td>{lang === 'ar' ? li.label_ar : li.label_en}</td>
                          <td style={{ textAlign: 'end' }}>{formatEgp(li.amount_egp, lang)}</td>
                        </tr>
                      ))}
                      <tr>
                        <th>{lang === 'ar' ? 'الإجمالي النهائي' : 'Total'}</th>
                        <th style={{ textAlign: 'end' }}>{formatEgp(inv.total_egp, lang)}</th>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'notifications' && (
        notifications.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-sm">
            {notifications.map((n) => (
              <div key={n.id} className="card row-between" style={{ borderColor: n.is_read ? undefined : 'var(--primary)' }}>
                <div>
                  <strong className="row"><Bell size={15} /> {lang === 'ar' ? n.title_ar : n.title_en}</strong>
                  <div className="small muted">{lang === 'ar' ? n.body_ar : n.body_en}</div>
                </div>
                {!n.is_read && <button type="button" className="btn btn-outline btn-sm" onClick={() => markRead(n.id)}>{t('yes')}</button>}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
