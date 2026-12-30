import React, { useEffect, useState } from 'react';
import { Upload, Download } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';

export default function SupplierDashboard() {
  const { lang, t } = useApp();
  const [tab, setTab] = useState('offers');
  const [profile, setProfile] = useState(null);
  const [offers, setOffers] = useState([]);
  const [parts, setParts] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [msg, setMsg] = useState('');
  const [offerForm, setOfferForm] = useState({ spare_part_id: '', condition_type: 'original', price_egp: '', stock_status: 'in_stock', stock_quantity: '', warranty_en: '' });
  const [replyDrafts, setReplyDrafts] = useState({});
  const [uploadFile, setUploadFile] = useState(null);

  const loadAll = async () => {
    const [p, o, pts, inq] = await Promise.all([
      apiRequest('/supplier/profile').catch(() => ({ profile: null })),
      apiRequest('/supplier/offers').catch(() => ({ offers: [] })),
      apiRequest('/parts?limit=100').catch(() => ({ parts: [] })),
      apiRequest('/inquiries').catch(() => ({ inquiries: [] })),
    ]);
    setProfile(p.profile);
    setOffers(o.offers || []);
    setParts(pts.parts || []);
    setInquiries(inq.inquiries || []);
  };

  useEffect(() => { loadAll(); }, []);

  const addOffer = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/supplier/offers', { method: 'POST', body: offerForm });
      setOfferForm({ spare_part_id: '', condition_type: 'original', price_egp: '', stock_status: 'in_stock', stock_quantity: '', warranty_en: '' });
      setMsg(t('save') + ' ✓');
      loadAll();
    } catch (err) { setMsg(err.message); }
  };

  const quickUpdate = async (offerId, patch) => {
    await apiRequest(`/supplier/offers/${offerId}`, { method: 'PATCH', body: patch });
    setMsg(t('lastUpdated') + ' ✓');
    loadAll();
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) return;
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('target_type', 'supplier_offers');
    fd.append('data_source', `supplier:${profile?.business_name_en || 'upload'}`);
    try {
      const res = await apiRequest('/imports/upload', { method: 'POST', body: fd, isForm: true });
      setMsg(`Batch #${res.batch_id} staged for Admin review (${res.stats.total} rows).`);
      setUploadFile(null);
    } catch (err) { setMsg(err.message); }
  };

  const replyInquiry = async (id) => {
    await apiRequest(`/inquiries/${id}/reply`, { method: 'PATCH', body: { reply: replyDrafts[id] } });
    setMsg(t('submit') + ' ✓');
    loadAll();
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('dashSupplier')}</h1>
          {profile && (
            <div className="row" style={{ marginTop: 6 }}>
              <span className="muted">{lang === 'ar' ? profile.business_name_ar : profile.business_name_en}</span>
              <span className={`badge ${profile.verification_status === 'verified' ? 'badge-green' : 'badge-amber'}`}>{t(profile.verification_status)}</span>
            </div>
          )}
        </div>
      </div>

      {profile && profile.verification_status !== 'verified' && (
        <div className="alert alert-warn">{t('pendingNotice')}</div>
      )}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'offers' ? 'active' : ''}`} onClick={() => setTab('offers')}>{t('tabOffers')} ({offers.length})</button>
        <button type="button" className={`tab-btn ${tab === 'upload' ? 'active' : ''}`} onClick={() => setTab('upload')}>{t('tabUpload')}</button>
        <button type="button" className={`tab-btn ${tab === 'inquiries' ? 'active' : ''}`} onClick={() => setTab('inquiries')}>{t('tabInquiries')} ({inquiries.length})</button>
      </div>

      {tab === 'offers' && (
        <div className="stack-md">
          <form className="card stack-sm" onSubmit={addOffer}>
            <h3>{lang === 'ar' ? 'إضافة أو تحديث عرض سعر لقطعة بالكتالوج' : 'Add / Update Offer for Catalog Part'}</h3>
            <div className="filters-bar" style={{ marginBottom: 0 }}>
              <select className="select" required value={offerForm.spare_part_id} onChange={(e) => setOfferForm({ ...offerForm, spare_part_id: e.target.value })} style={{ gridColumn: 'span 2' }}>
                <option value="">{t('partsTitle')}</option>
                {parts.map((p) => <option key={p.id} value={p.id}>{p.oem_number} — {lang === 'ar' ? p.name_ar : p.name_en}</option>)}
              </select>
              <select className="select" value={offerForm.condition_type} onChange={(e) => setOfferForm({ ...offerForm, condition_type: e.target.value })}>
                <option value="original">{t('original')}</option>
                <option value="oem">{t('oem')}</option>
                <option value="aftermarket">{t('aftermarket')}</option>
                <option value="used">{t('used')}</option>
              </select>
              <input type="number" step="0.01" min="0" className="input" placeholder={t('priceEgp')} value={offerForm.price_egp} onChange={(e) => setOfferForm({ ...offerForm, price_egp: e.target.value })} />
              <select className="select" value={offerForm.stock_status} onChange={(e) => setOfferForm({ ...offerForm, stock_status: e.target.value })}>
                <option value="in_stock">{t('in_stock')}</option>
                <option value="low_stock">{t('low_stock')}</option>
                <option value="out_of_stock">{t('out_of_stock')}</option>
                <option value="on_order">{t('on_order')}</option>
              </select>
              <input type="number" min="0" className="input" placeholder={lang === 'ar' ? 'الكمية' : 'Qty'} value={offerForm.stock_quantity} onChange={(e) => setOfferForm({ ...offerForm, stock_quantity: e.target.value })} />
              <input className="input" placeholder={t('warranty')} value={offerForm.warranty_en} onChange={(e) => setOfferForm({ ...offerForm, warranty_en: e.target.value })} />
              <button type="submit" className="btn btn-primary">{t('save')}</button>
            </div>
          </form>

          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t('oemNumber')}</th><th>{t('classification')}</th><th>{t('priceEgp')}</th><th>{t('availability')}</th><th>{t('lastUpdated')}</th><th>{t('actions')}</th></tr></thead>
              <tbody>
                {offers.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <strong className="mono">{o.oem_number}</strong>
                      <div className="small muted">{lang === 'ar' ? o.part_name_ar : o.part_name_en}</div>
                    </td>
                    <td><span className="badge badge-primary">{t(o.condition_type)}</span></td>
                    <td>{o.price_egp != null ? formatEgp(o.price_egp, lang) : <span className="price-unavailable">{t('priceUnavailable')}</span>}</td>
                    <td><span className="badge badge-slate">{t(o.stock_status)}</span></td>
                    <td className="small muted">{formatDate(o.last_price_update, lang)}</td>
                    <td className="row">
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => quickUpdate(o.id, { stock_status: o.stock_status === 'in_stock' ? 'out_of_stock' : 'in_stock' })}>
                        {o.stock_status === 'in_stock' ? t('out_of_stock') : t('in_stock')}
                      </button>
                    </td>
                  </tr>
                ))}
                {offers.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center' }} className="muted">{t('noResults')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'upload' && (
        <div className="card stack-md">
          <div className="row">
            <a className="btn btn-outline btn-sm" href="/api/imports/templates/supplier_offers?format=csv"><Download size={14} /> {t('downloadCsv')}</a>
            <a className="btn btn-outline btn-sm" href="/api/imports/templates/supplier_offers?format=xlsx"><Download size={14} /> {t('downloadXlsx')}</a>
          </div>
          <form className="stack-sm" onSubmit={handleUpload}>
            <input type="file" accept=".csv,.xlsx,.xls" className="input" required onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
            <button type="submit" className="btn btn-primary"><Upload size={15} /> {t('uploadFile')}</button>
          </form>
        </div>
      )}

      {tab === 'inquiries' && (
        inquiries.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-sm">
            {inquiries.map((inq) => (
              <div key={inq.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{lang === 'ar' ? inq.part_name_ar : inq.part_name_en} ({inq.oem_number})</strong>
                  <span className="badge badge-slate">{inq.status}</span>
                </div>
                <div className="small muted">{inq.customer_name} · {inq.customer_phone || '—'}</div>
                <p className="small">{inq.message}</p>
                {inq.supplier_reply ? (
                  <div className="alert alert-success small">{inq.supplier_reply}</div>
                ) : (
                  <div className="row">
                    <input className="input" placeholder={lang === 'ar' ? 'اكتب الرد...' : 'Write reply...'} value={replyDrafts[inq.id] || ''} onChange={(e) => setReplyDrafts({ ...replyDrafts, [inq.id]: e.target.value })} />
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => replyInquiry(inq.id)}>{t('submit')}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
