import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';

export default function ServiceCenterDashboard() {
  const { lang, t } = useApp();
  const [tab, setTab] = useState('requests');
  const [profile, setProfile] = useState(null);
  const [requests, setRequests] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [msg, setMsg] = useState('');

  const [quoteDraft, setQuoteDraft] = useState({ request_id: null, labor_cost_egp: '', parts_cost_egp: '', estimated_days: '1', appointment_datetime: '', notes_en: '' });
  const [updateDraft, setUpdateDraft] = useState({ request_id: null, status_stage: 'repairing', note_en: '', additional_cost_egp: '', additional_cost_reason: '' });

  const loadAll = async () => {
    const [p, r, inv] = await Promise.all([
      apiRequest('/service-centers/me/profile').catch(() => ({ profile: null })),
      apiRequest('/maintenance/requests').catch(() => ({ requests: [] })),
      apiRequest('/maintenance/invoices').catch(() => ({ invoices: [] })),
    ]);
    setProfile(p.profile);
    setRequests(r.requests || []);
    setInvoices(inv.invoices || []);
  };

  useEffect(() => { loadAll(); }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/service-centers/me/profile', {
        method: 'PUT',
        body: {
          ...profile,
          supported_brands: typeof profile.supported_brands === 'string'
            ? profile.supported_brands.split(',').map((s) => s.trim()).filter(Boolean)
            : profile.supported_brands,
          services: typeof profile.services === 'string'
            ? profile.services.split(',').map((s) => s.trim()).filter(Boolean)
            : profile.services,
        },
      });
      setMsg(t('save') + ' ✓');
      loadAll();
    } catch (err) { setMsg(err.message); }
  };

  const sendQuote = async (e) => {
    e.preventDefault();
    await apiRequest(`/maintenance/requests/${quoteDraft.request_id}/quotations`, { method: 'POST', body: quoteDraft });
    setQuoteDraft({ request_id: null, labor_cost_egp: '', parts_cost_egp: '', estimated_days: '1', appointment_datetime: '', notes_en: '' });
    setMsg(t('submitQuote') + ' ✓');
    loadAll();
  };

  const sendUpdate = async (e) => {
    e.preventDefault();
    await apiRequest(`/maintenance/requests/${updateDraft.request_id}/updates`, { method: 'POST', body: updateDraft });
    setUpdateDraft({ request_id: null, status_stage: 'repairing', note_en: '', additional_cost_egp: '', additional_cost_reason: '' });
    setMsg(t('addRepairUpdate') + ' ✓');
    loadAll();
  };

  const completeJob = async (reqId) => {
    await apiRequest(`/maintenance/requests/${reqId}/complete`, { method: 'POST', body: {} });
    setMsg(t('completeAndInvoice') + ' ✓');
    loadAll();
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('dashCenter')}</h1>
          {profile && (
            <div className="row" style={{ marginTop: 6 }}>
              <span className="muted">{lang === 'ar' ? profile.name_ar : profile.name_en}</span>
              <span className={`badge ${profile.verification_status === 'verified' ? 'badge-green' : 'badge-amber'}`}>{t(profile.verification_status)}</span>
            </div>
          )}
        </div>
      </div>

      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'requests' ? 'active' : ''}`} onClick={() => setTab('requests')}>{t('tabRequests')} ({requests.length})</button>
        <button type="button" className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>{t('tabInvoices')} ({invoices.length})</button>
        <button type="button" className={`tab-btn ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>{t('tabProfile')}</button>
      </div>

      {tab === 'requests' && (
        <div className="stack-md">
          {requests.length === 0 ? <div className="empty-state">{t('noResults')}</div> : requests.map((r) => (
            <div key={r.id} className="card stack-sm">
              <div className="row-between">
                <h3>#{r.id} — {r.vehicle_label}</h3>
                <span className="badge badge-primary">{r.status}</span>
              </div>
              <div className="small muted">{r.customer_name} · {r.customer_phone || '—'} · {r.service_type} · {r.governorate}</div>
              <p className="small">{r.description}</p>
              <div className="row">
                {['open', 'quoted'].includes(r.status) && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setQuoteDraft({ ...quoteDraft, request_id: r.id })}>{t('submitQuote')}</button>
                )}
                {['accepted', 'in_progress', 'awaiting_extra_approval'].includes(r.status) && (
                  <>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setUpdateDraft({ ...updateDraft, request_id: r.id })}>{t('addRepairUpdate')}</button>
                    <button type="button" className="btn btn-success btn-sm" onClick={() => completeJob(r.id)}>{t('completeAndInvoice')}</button>
                  </>
                )}
              </div>

              {quoteDraft.request_id === r.id && (
                <form className="spec-cell stack-sm" onSubmit={sendQuote}>
                  <div className="grid-3">
                    <input type="number" className="input" required placeholder={t('laborCost')} value={quoteDraft.labor_cost_egp} onChange={(e) => setQuoteDraft({ ...quoteDraft, labor_cost_egp: e.target.value })} />
                    <input type="number" className="input" required placeholder={t('partsCost')} value={quoteDraft.parts_cost_egp} onChange={(e) => setQuoteDraft({ ...quoteDraft, parts_cost_egp: e.target.value })} />
                    <input type="datetime-local" className="input" value={quoteDraft.appointment_datetime} onChange={(e) => setQuoteDraft({ ...quoteDraft, appointment_datetime: e.target.value })} />
                  </div>
                  <input className="input" placeholder={t('notes')} value={quoteDraft.notes_en} onChange={(e) => setQuoteDraft({ ...quoteDraft, notes_en: e.target.value })} />
                  <div className="row">
                    <button type="submit" className="btn btn-primary btn-sm">{t('submit')}</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setQuoteDraft({ ...quoteDraft, request_id: null })}>{t('cancel')}</button>
                  </div>
                </form>
              )}

              {updateDraft.request_id === r.id && (
                <form className="spec-cell stack-sm" onSubmit={sendUpdate}>
                  <div className="grid-2">
                    <select className="select" value={updateDraft.status_stage} onChange={(e) => setUpdateDraft({ ...updateDraft, status_stage: e.target.value })}>
                      <option value="inspection">Inspection</option>
                      <option value="parts_ordered">Parts Ordered</option>
                      <option value="repairing">Repairing</option>
                      <option value="quality_check">Quality Check</option>
                      <option value="ready_for_pickup">Ready for Pickup</option>
                    </select>
                    <input className="input" placeholder={t('notes')} value={updateDraft.note_en} onChange={(e) => setUpdateDraft({ ...updateDraft, note_en: e.target.value })} />
                    <input type="number" className="input" placeholder={t('extraCost')} value={updateDraft.additional_cost_egp} onChange={(e) => setUpdateDraft({ ...updateDraft, additional_cost_egp: e.target.value })} />
                    <input className="input" placeholder={t('extraReason')} value={updateDraft.additional_cost_reason} onChange={(e) => setUpdateDraft({ ...updateDraft, additional_cost_reason: e.target.value })} />
                  </div>
                  <div className="row">
                    <button type="submit" className="btn btn-primary btn-sm">{t('submit')}</button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setUpdateDraft({ ...updateDraft, request_id: null })}>{t('cancel')}</button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'invoices' && (
        invoices.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>#</th><th>{t('model')}</th><th>{t('fullName')}</th><th>{t('priceEgp')}</th><th>{t('lastUpdated')}</th></tr></thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="mono">{inv.invoice_number}</td>
                    <td>{inv.vehicle_label}</td>
                    <td>{inv.customer_name}</td>
                    <td><strong>{formatEgp(inv.total_egp, lang)}</strong></td>
                    <td className="small muted">{formatDate(inv.issued_at, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {tab === 'profile' && profile && (
        <form className="card stack-sm" onSubmit={saveProfile}>
          <div className="grid-2">
            <div className="field"><label className="label">{t('businessNameEn')}</label><input className="input" value={profile.name_en || ''} onChange={(e) => setProfile({ ...profile, name_en: e.target.value })} /></div>
            <div className="field"><label className="label">{t('businessNameAr')}</label><input className="input" value={profile.name_ar || ''} onChange={(e) => setProfile({ ...profile, name_ar: e.target.value })} /></div>
            <div className="field"><label className="label">{t('phone')}</label><input className="input" value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
            <div className="field"><label className="label">{t('city')}</label><input className="input" value={profile.city || ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} /></div>
            <div className="field"><label className="label">Latitude</label><input className="input mono" value={profile.latitude ?? ''} onChange={(e) => setProfile({ ...profile, latitude: e.target.value })} /></div>
            <div className="field"><label className="label">Longitude</label><input className="input mono" value={profile.longitude ?? ''} onChange={(e) => setProfile({ ...profile, longitude: e.target.value })} /></div>
          </div>
          <div className="field"><label className="label">{lang === 'ar' ? 'الماركات المدعومة (مفصولة بفاصلة)' : 'Supported brands (comma-separated slugs)'}</label><input className="input" value={Array.isArray(profile.supported_brands) ? profile.supported_brands.join(', ') : (profile.supported_brands || '')} onChange={(e) => setProfile({ ...profile, supported_brands: e.target.value })} /></div>
          <button type="submit" className="btn btn-primary">{t('save')}</button>
        </form>
      )}
    </div>
  );
}
