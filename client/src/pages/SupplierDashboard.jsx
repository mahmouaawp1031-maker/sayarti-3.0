import React, { useEffect, useState } from 'react';
import { Upload, Download, Edit3, Check, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';
import LocationPicker from '../components/LocationPicker';

export default function SupplierDashboard() {
  const { lang, t } = useApp();
  const [tab, setTab] = useState('offers');
  const [profile, setProfile] = useState(null);
  const [governorates, setGovernorates] = useState([]);
  const [offers, setOffers] = useState([]);
  const [parts, setParts] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [offerForm, setOfferForm] = useState({ spare_part_id: '', condition_type: 'original', price_egp: '', stock_status: 'in_stock', stock_quantity: '', warranty_en: '' });
  const [editOfferId, setEditOfferId] = useState(null);
  const [editPriceDraft, setEditPriceDraft] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [uploadFile, setUploadFile] = useState(null);

  const loadAll = async () => {
    const [p, o, pts, inq, govs] = await Promise.all([
      apiRequest('/supplier/profile').catch(() => ({ profile: null })),
      apiRequest('/supplier/offers').catch(() => ({ offers: [] })),
      apiRequest('/parts?limit=100').catch(() => ({ parts: [] })),
      apiRequest('/inquiries').catch(() => ({ inquiries: [] })),
      apiRequest('/meta/governorates').catch(() => ({ governorates: [] })),
    ]);
    setProfile(p.profile);
    setOffers(o.offers || []);
    setParts(pts.parts || []);
    setInquiries(inq.inquiries || []);
    setGovernorates(govs.governorates || []);
  };

  useEffect(() => { loadAll(); }, []);

  const addOffer = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrMsg('');
    try {
      await apiRequest('/supplier/offers', { method: 'POST', body: offerForm });
      setOfferForm({ spare_part_id: '', condition_type: 'original', price_egp: '', stock_status: 'in_stock', stock_quantity: '', warranty_en: '' });
      setMsg(
        profile && profile.verification_status !== 'verified'
          ? t('pendingOfferSavedNotice')
          : `${t('save')} ✓`
      );
      loadAll();
    } catch (err) {
      setErrMsg(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  const quickUpdate = async (offerId, patch) => {
    setMsg('');
    setErrMsg('');
    try {
      await apiRequest(`/supplier/offers/${offerId}`, { method: 'PATCH', body: patch });
      setMsg(t('lastUpdated') + ' ✓');
      loadAll();
    } catch (err) {
      setErrMsg(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  const saveInlinePrice = async (offerId) => {
    setMsg('');
    setErrMsg('');
    try {
      await apiRequest(`/supplier/offers/${offerId}`, {
        method: 'PATCH',
        body: { price_egp: editPriceDraft === '' ? null : editPriceDraft },
      });
      setEditOfferId(null);
      setEditPriceDraft('');
      setMsg(
        profile && profile.verification_status !== 'verified'
          ? t('pendingOfferSavedNotice')
          : `${t('lastUpdated')} ✓`
      );
      loadAll();
    } catch (err) {
      setErrMsg(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrMsg('');
    try {
      const res = await apiRequest('/supplier/profile', {
        method: 'PUT',
        body: {
          business_name_en: profile.business_name_en,
          business_name_ar: profile.business_name_ar,
          governorate: profile.governorate,
          city: profile.city,
          address_en: profile.address_en,
          address_ar: profile.address_ar,
          phone: profile.phone,
          whatsapp: profile.whatsapp,
          latitude: profile.latitude ?? '',
          longitude: profile.longitude ?? '',
        },
      });
      setProfile(res.profile);
      setMsg(t('save') + ' ✓');
    } catch (err) {
      setErrMsg(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!uploadFile) return;
    setMsg('');
    setErrMsg('');
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('target_type', 'supplier_offers');
    fd.append('data_source', `supplier:${profile?.business_name_en || 'upload'}`);
    try {
      const res = await apiRequest('/imports/upload', { method: 'POST', body: fd, isForm: true });
      setMsg(`Batch #${res.batch_id} staged for Admin review (${res.stats.total} rows).`);
      setUploadFile(null);
    } catch (err) { setErrMsg(err.message); }
  };

  const replyInquiry = async (id) => {
    await apiRequest(`/inquiries/${id}/reply`, { method: 'PATCH', body: { reply: replyDrafts[id] } });
    setMsg(t('submit') + ' ✓');
    loadAll();
  };

  const isVerified = profile?.verification_status === 'verified';

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('dashSupplier')}</h1>
          {profile && (
            <div className="row" style={{ marginTop: 6 }}>
              <span className="muted">{lang === 'ar' ? profile.business_name_ar : profile.business_name_en}</span>
              <span className={`badge ${isVerified ? 'badge-green' : 'badge-amber'}`}>{t(profile.verification_status)}</span>
            </div>
          )}
        </div>
      </div>

      {profile && !isVerified && (
        <div className="alert alert-warn" id="supplier-pending-banner">
          {t('pendingSupplierPartsBanner')}
        </div>
      )}
      {errMsg && <div className="alert alert-error">{errMsg}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'offers' ? 'active' : ''}`} onClick={() => setTab('offers')}>{t('tabOffers')} ({offers.length})</button>
        <button type="button" className={`tab-btn ${tab === 'profile' ? 'active' : ''}`} onClick={() => setTab('profile')}>{t('tabProfileLocation')}</button>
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
                      <div style={{ marginTop: 4 }}>
                        <span className={`badge ${isVerified ? 'badge-green' : 'badge-amber'}`}>
                          {isVerified ? t('visibleToCustomersBadge') : t('pendingOfferHiddenBadge')}
                        </span>
                      </div>
                    </td>
                    <td><span className="badge badge-primary">{t(o.condition_type)}</span></td>
                    <td>
                      {editOfferId === o.id ? (
                        <div className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="input"
                            style={{ width: 96, paddingBlock: 4 }}
                            value={editPriceDraft}
                            onChange={(e) => setEditPriceDraft(e.target.value)}
                            aria-label={t('priceEgp')}
                          />
                          <button type="button" className="btn btn-success btn-sm" onClick={() => saveInlinePrice(o.id)} title={t('updatePriceBtn')}><Check size={14} /></button>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => { setEditOfferId(null); setEditPriceDraft(''); }} title={t('cancel')}><X size={14} /></button>
                        </div>
                      ) : (
                        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                          {o.price_egp != null ? formatEgp(o.price_egp, lang) : <span className="price-unavailable">{t('priceUnavailable')}</span>}
                          <button
                            type="button"
                            className="icon-btn"
                            title={t('editPrice')}
                            aria-label={t('editPrice')}
                            onClick={() => { setEditOfferId(o.id); setEditPriceDraft(o.price_egp != null ? String(o.price_egp) : ''); }}
                          >
                            <Edit3 size={13} />
                          </button>
                        </div>
                      )}
                    </td>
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

      {tab === 'profile' && profile && (
        <form className="card stack-md" onSubmit={saveProfile}>
          <div className="grid-2">
            <div className="field"><label className="label">{t('businessNameEn')}</label><input className="input" value={profile.business_name_en || ''} onChange={(e) => setProfile({ ...profile, business_name_en: e.target.value })} /></div>
            <div className="field"><label className="label">{t('businessNameAr')}</label><input className="input" value={profile.business_name_ar || ''} onChange={(e) => setProfile({ ...profile, business_name_ar: e.target.value })} /></div>
            <div className="field">
              <label className="label">{t('governorate')}</label>
              <select className="select" value={profile.governorate || ''} onChange={(e) => setProfile({ ...profile, governorate: e.target.value })}>
                {governorates.map((g) => <option key={g.key} value={g.key}>{lang === 'ar' ? g.ar : g.en}</option>)}
              </select>
            </div>
            <div className="field"><label className="label">{t('city')}</label><input className="input" value={profile.city || ''} onChange={(e) => setProfile({ ...profile, city: e.target.value })} /></div>
            <div className="field"><label className="label">{t('address')} (EN)</label><input className="input" value={profile.address_en || ''} onChange={(e) => setProfile({ ...profile, address_en: e.target.value })} /></div>
            <div className="field"><label className="label">{t('address')} (AR)</label><input className="input" value={profile.address_ar || ''} onChange={(e) => setProfile({ ...profile, address_ar: e.target.value })} /></div>
            <div className="field"><label className="label">{t('phone')}</label><input className="input" dir="ltr" value={profile.phone || ''} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></div>
            <div className="field"><label className="label">WhatsApp</label><input className="input" dir="ltr" value={profile.whatsapp || ''} onChange={(e) => setProfile({ ...profile, whatsapp: e.target.value })} /></div>
          </div>

          <LocationPicker
            latitude={profile.latitude}
            longitude={profile.longitude}
            onChange={({ latitude, longitude }) => setProfile((prev) => ({ ...prev, latitude, longitude }))}
            lang={lang}
            t={t}
          />

          <button type="submit" className="btn btn-primary" id="supplier-profile-save-btn">{t('save')}</button>
        </form>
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
