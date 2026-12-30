import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Upload, Check, X, KeyRound, Trash2, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';

export default function AdminDashboard() {
  const { lang, t } = useApp();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(searchParams.get('tab') || 'overview');
  const [stats, setStats] = useState(null);
  const [coverage, setCoverage] = useState(null);
  const [businesses, setBusinesses] = useState({ suppliers: [], service_centers: [] });
  const [users, setUsers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [batchDetail, setBatchDetail] = useState(null);
  const [priceOffers, setPriceOffers] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [feeds, setFeeds] = useState([]);
  const [aiConfig, setAiConfig] = useState(null);
  const [aiForm, setAiForm] = useState({ api_key: '', model: 'gemini-3.5-flash-lite' });
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuccess, setAiSuccess] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);
  const [pwForm, setPwForm] = useState({ current_password: '', new_password: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [msg, setMsg] = useState('');

  const [uploadForm, setUploadForm] = useState({ target_type: 'vehicles', data_source: '', source_url: '', file: null });
  const [feedForm, setFeedForm] = useState({ feed_name: '', endpoint_url: '' });
  const [newApiKey, setNewApiKey] = useState('');

  const loadAll = async () => {
    const [st, cov, bus, us, ba, po, co, fe, ai] = await Promise.all([
      apiRequest('/admin/stats').catch(() => ({ stats: null })),
      apiRequest('/admin/coverage').catch(() => ({ coverage: null })),
      apiRequest('/admin/businesses').catch(() => ({ suppliers: [], service_centers: [] })),
      apiRequest('/admin/users').catch(() => ({ users: [] })),
      apiRequest('/imports/batches').catch(() => ({ batches: [] })),
      apiRequest('/admin/price-monitor').catch(() => ({ offers: [] })),
      apiRequest('/admin/complaints').catch(() => ({ complaints: [] })),
      apiRequest('/admin/feeds').catch(() => ({ feeds: [] })),
      apiRequest('/admin/ai-config').catch(() => ({ config: null })),
    ]);
    setStats(st.stats);
    setCoverage(cov.coverage);
    setBusinesses(bus);
    setUsers(us.users || []);
    setBatches(ba.batches || []);
    setPriceOffers(po.offers || []);
    setComplaints(co.complaints || []);
    setFeeds(fe.feeds || []);
    if (ai?.config) {
      setAiConfig(ai.config);
      setAiForm((prev) => ({ ...prev, model: ai.config.model || 'gemini-3.5-flash-lite' }));
    }
  };

  useEffect(() => { loadAll(); }, []);

  const saveAiConfig = async (e) => {
    e.preventDefault();
    setAiBusy(true);
    setMsg('');
    setAiError('');
    setAiSuccess('');
    setAiTestResult(null);
    try {
      const res = await apiRequest('/admin/ai-config', {
        method: 'PUT',
        body: { api_key: aiForm.api_key, model: aiForm.model },
      });
      setAiConfig(res.config);
      setAiForm((prev) => ({ ...prev, api_key: '' }));
      setShowAiKey(false);
      setAiSuccess(t('aiSavedMsg'));
    } catch (err) {
      setAiError(lang === 'ar' ? (err.data?.error_ar || err.message) : (err.data?.error || err.message));
    } finally {
      setAiBusy(false);
    }
  };

  const testAiConfig = async () => {
    setAiBusy(true);
    setAiTestResult(null);
    setAiError('');
    setAiSuccess('');
    setMsg('');
    try {
      if (aiForm.api_key.trim().length > 0) {
        try {
          const savedRes = await apiRequest('/admin/ai-config', {
            method: 'PUT',
            body: { api_key: aiForm.api_key, model: aiForm.model },
          });
          setAiConfig(savedRes.config);
          setAiForm((prev) => ({ ...prev, api_key: '' }));
          setShowAiKey(false);
          setAiSuccess(t('aiSavedMsg'));
        } catch (saveErr) {
          setAiError(lang === 'ar' ? (saveErr.data?.error_ar || saveErr.message) : (saveErr.data?.error || saveErr.message));
          return;
        }
      }
      const res = await apiRequest('/admin/ai-config/test', {
        method: 'POST',
        body: { lang },
      });
      setAiTestResult(res);
    } catch (err) {
      setAiTestResult({
        ok: false,
        ai_status: 'request_error',
        message_ar: err.data?.error_ar || err.message,
        message_en: err.data?.error || err.message,
      });
    } finally {
      setAiBusy(false);
    }
  };

  const clearAiConfig = async () => {
    setAiBusy(true);
    setAiTestResult(null);
    setAiError('');
    setAiSuccess('');
    setMsg('');
    try {
      const res = await apiRequest('/admin/ai-config', { method: 'DELETE' });
      setAiConfig(res.config);
      setAiSuccess(t('aiClearedMsg'));
    } catch (err) {
      setAiError(lang === 'ar' ? (err.data?.error_ar || err.message) : (err.data?.error || err.message));
    } finally {
      setAiBusy(false);
    }
  };

  const changeAdminPassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: pwForm,
      });
      setPwForm({ current_password: '', new_password: '' });
      setPwMsg(t('passwordChangedMsg'));
    } catch (err) {
      setPwErr(lang === 'ar' ? (err.data?.error_ar || err.message) : (err.data?.error || err.message));
    }
  };

  const verifySupplier = async (id, status) => {
    await apiRequest(`/admin/businesses/suppliers/${id}/verify`, { method: 'PATCH', body: { status } });
    setMsg(`Supplier #${id} → ${status}`);
    loadAll();
  };

  const verifyCenter = async (id, status) => {
    await apiRequest(`/admin/businesses/service-centers/${id}/verify`, { method: 'PATCH', body: { status } });
    setMsg(`Service Center #${id} → ${status}`);
    loadAll();
  };

  const handleImportUpload = async (e) => {
    e.preventDefault();
    if (!uploadForm.file) return;
    const fd = new FormData();
    fd.append('file', uploadForm.file);
    fd.append('target_type', uploadForm.target_type);
    fd.append('data_source', uploadForm.data_source || 'admin_import');
    if (uploadForm.source_url) fd.append('source_url', uploadForm.source_url);
    try {
      const res = await apiRequest('/imports/upload', { method: 'POST', body: fd, isForm: true });
      setMsg(`Batch #${res.batch_id} staged: ${res.stats.total} rows (${res.stats.duplicate} duplicates, ${res.stats.error} errors).`);
      setUploadForm({ ...uploadForm, file: null });
      loadAll();
    } catch (err) { setMsg(err.message); }
  };

  const openBatch = async (id) => {
    const d = await apiRequest(`/imports/batches/${id}`);
    setBatchDetail(d);
  };

  const reviewBatch = async (id, decision, duplicateStrategy = 'skip') => {
    const res = await apiRequest(`/imports/batches/${id}/review`, { method: 'POST', body: { decision, duplicateStrategy } });
    setMsg(`Batch #${id} ${res.status}: inserted=${res.inserted}, updated=${res.updated}, skipped=${res.skipped}`);
    setBatchDetail(null);
    loadAll();
  };

  const createFeed = async (e) => {
    e.preventDefault();
    const res = await apiRequest('/admin/feeds', { method: 'POST', body: feedForm });
    setNewApiKey(res.api_key);
    setFeedForm({ feed_name: '', endpoint_url: '' });
    loadAll();
  };

  const deleteFeed = async (id) => {
    await apiRequest(`/admin/feeds/${id}`, { method: 'DELETE' });
    loadAll();
  };

  const toggleUser = async (id, isActive) => {
    await apiRequest(`/admin/users/${id}`, { method: 'PATCH', body: { is_active: !isActive } });
    loadAll();
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('dashAdmin')}</h1>
          <p className="muted">{t('appTagline')}</p>
        </div>
      </div>

      {msg && <div className="alert alert-info">{msg}</div>}

      <div className="tabs">
        <button type="button" className={`tab-btn ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}>{t('tabOverview')}</button>
        <button type="button" className={`tab-btn ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>{t('tabAiSettings')}</button>
        <button type="button" className={`tab-btn ${tab === 'imports' ? 'active' : ''}`} onClick={() => setTab('imports')}>{t('tabImports')} ({batches.length})</button>
        <button type="button" className={`tab-btn ${tab === 'verifications' ? 'active' : ''}`} onClick={() => setTab('verifications')}>{t('tabVerifications')}</button>
        <button type="button" className={`tab-btn ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>{t('tabUsers')} ({users.length})</button>
        <button type="button" className={`tab-btn ${tab === 'prices' ? 'active' : ''}`} onClick={() => setTab('prices')}>{t('tabPriceMonitor')}</button>
        <button type="button" className={`tab-btn ${tab === 'complaints' ? 'active' : ''}`} onClick={() => setTab('complaints')}>{t('tabComplaints')} ({complaints.length})</button>
        <button type="button" className={`tab-btn ${tab === 'feeds' ? 'active' : ''}`} onClick={() => setTab('feeds')}>{t('tabFeeds')} ({feeds.length})</button>
      </div>

      {tab === 'overview' && stats && coverage && (
        <div className="stack-md">
          <div className="grid-4">
            <div className="stat-card"><div className="stat-value">{stats.brands_count}</div><div className="stat-label">{t('statBrands')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.models_count}</div><div className="stat-label">{t('statModels')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.trims_count}</div><div className="stat-label">{t('statTrims')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.spare_parts_count}</div><div className="stat-label">{t('statParts')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.verified_suppliers_count}</div><div className="stat-label">{lang === 'ar' ? 'موردون موثقون' : 'Verified Suppliers'}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.active_priced_offers_count}</div><div className="stat-label">{t('statOffers')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.verified_service_centers_count}</div><div className="stat-label">{t('statCenters')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.official_service_centers_count ?? 0}</div><div className="stat-label">{t('legendOfficial')}</div></div>
            <div className="stat-card"><div className="stat-value">{stats.pending_imports_count}</div><div className="stat-label">{lang === 'ar' ? 'دفعات استيراد معلقة' : 'Pending Imports'}</div></div>
          </div>

          {aiConfig && (
            <div className={`alert ${aiConfig.configured ? 'alert-success' : 'alert-warn'} row-between`} style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <strong>{aiConfig.configured ? t('aiConnectedTitle') : t('aiNotConfiguredTitle')}</strong>
                <div className="small">
                  {t('aiModelLabel')}: <span className="mono">{aiConfig.model}</span>
                  {aiConfig.key_hint ? ` · ${aiConfig.key_hint}` : ''}
                </div>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('ai')}>
                <KeyRound size={14} /> {t('tabAiSettings')}
              </button>
            </div>
          )}

          <div className="card stack-sm">
            <h3>{lang === 'ar' ? 'تقرير تغطية البيانات والنواقص' : 'Data Coverage & Missing Information Report'}</h3>
            <p className="small muted">{lang === 'ar' ? coverage.notice_ar : coverage.notice_en}</p>
            <div className="grid-3 small">
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'قطع بدون سعر موثق' : 'Parts without verified price'}</div><strong>{coverage.parts_without_verified_price} / {coverage.spare_parts_total}</strong></div>
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'قطع بدون صورة' : 'Parts without image'}</div><strong>{coverage.parts_without_image} / {coverage.spare_parts_total}</strong></div>
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'فئات بدون قطع حتى الآن' : 'Empty categories'}</div><strong>{coverage.empty_categories.map((c) => (lang === 'ar' ? c.name_ar : c.name_en)).join(' · ') || 'None'}</strong></div>
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'فئات ينقصها الأبعاد' : 'Trims missing dimensions'}</div><strong>{coverage.trims_missing_summary.missing_dimensions} / {coverage.trims_missing_summary.total_trims}</strong></div>
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'فئات ينقصها مقاس الإطار' : 'Trims missing tire size'}</div><strong>{coverage.trims_missing_summary.missing_tire_size} / {coverage.trims_missing_summary.total_trims}</strong></div>
              <div className="spec-cell"><div className="muted">{lang === 'ar' ? 'فئات ينقصها البطارية' : 'Trims missing battery spec'}</div><strong>{coverage.trims_missing_summary.missing_battery_spec} / {coverage.trims_missing_summary.total_trims}</strong></div>
            </div>
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="stack-md">
          <div className="card stack-md" id="admin-ai-config-card">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h3>{t('aiAdminHeading')}</h3>
                <p className="small muted">{t('aiAdminDesc')}</p>
              </div>
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <span className="badge badge-primary">{t('aiFreeTierBadge')}</span>
                <span className={`badge ${aiConfig?.configured ? 'badge-green' : 'badge-amber'}`}>
                  {aiConfig?.configured ? t('aiStatusConfigured') : t('aiStatusNotConfigured')}
                </span>
              </div>
            </div>

            {aiConfig && (
              <div className="grid-3 small">
                <div className="spec-cell">
                  <div className="muted">{t('aiKeySourceLabel')}</div>
                  <strong>
                    {aiConfig.key_source === 'env'
                      ? t('aiSourceEnv')
                      : aiConfig.key_source === 'admin_panel'
                        ? t('aiSourceAdminPanel')
                        : t('aiSourceNone')}
                  </strong>
                </div>
                <div className="spec-cell">
                  <div className="muted">{t('aiSavedKeyLabel')}</div>
                  <strong className="mono" dir="ltr">{aiConfig.key_hint || '—'}</strong>
                </div>
                <div className="spec-cell">
                  <div className="muted">{t('aiModelLabel')}</div>
                  <strong className="mono" dir="ltr">{aiConfig.model}</strong>
                </div>
              </div>
            )}

            {aiConfig?.env_override && (
              <div className="alert alert-info small">{t('aiEnvOverrideNotice')}</div>
            )}

            <form className="stack-sm" onSubmit={saveAiConfig}>
              <div className="grid-2">
                <div className="field">
                  <label className="label" htmlFor="admin-gemini-key-input">{t('aiKeyInputLabel')}</label>
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <input
                      id="admin-gemini-key-input"
                      type={showAiKey ? 'text' : 'password'}
                      className="input mono"
                      style={{ flex: 1, minWidth: 0 }}
                      autoComplete="off"
                      spellCheck={false}
                      dir="ltr"
                      placeholder={aiConfig?.has_stored_key ? t('aiKeyKeepPlaceholder') : 'AIza...'}
                      value={aiForm.api_key}
                      onChange={(e) => {
                        setAiForm({ ...aiForm, api_key: e.target.value });
                        if (aiError) setAiError('');
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setShowAiKey((v) => !v)}
                      aria-label={showAiKey ? (lang === 'ar' ? 'إخفاء المفتاح' : 'Hide key') : (lang === 'ar' ? 'إظهار المفتاح' : 'Show key')}
                      style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                    >
                      {showAiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span>{showAiKey ? (lang === 'ar' ? 'إخفاء' : 'Hide') : (lang === 'ar' ? 'إظهار' : 'Show')}</span>
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label className="label" htmlFor="admin-gemini-model-select">{t('aiModelLabel')}</label>
                  <select
                    id="admin-gemini-model-select"
                    className="select mono"
                    dir="ltr"
                    value={aiForm.model}
                    onChange={(e) => setAiForm({ ...aiForm, model: e.target.value })}
                  >
                    {(aiConfig?.allowed_free_models || ['gemini-3.5-flash-lite']).map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              {aiError && (
                <div className="alert alert-warn small" role="alert" id="admin-gemini-error">
                  {aiError}
                </div>
              )}
              {aiSuccess && (
                <div className="alert alert-success small" role="status" id="admin-gemini-success">
                  {aiSuccess}
                </div>
              )}

              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={aiBusy}>
                  <KeyRound size={15} /> {t('aiSaveKeyBtn')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={aiBusy || !(aiConfig?.configured || aiForm.api_key.trim().length > 0)}
                  onClick={testAiConfig}
                  id="admin-gemini-test-btn"
                >
                  {t('aiTestConnectionBtn')}
                </button>
                {aiConfig?.has_stored_key && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={aiBusy}
                    onClick={clearAiConfig}
                  >
                    <Trash2 size={14} /> {t('aiRemoveKeyBtn')}
                  </button>
                )}
              </div>
            </form>

            {aiTestResult && (
              <div className={`alert ${aiTestResult.ok ? 'alert-success' : 'alert-warn'} small stack-xs`} id="admin-gemini-test-result">
                <strong>
                  {aiTestResult.ok ? t('aiTestOkTitle') : t('aiTestFailTitle')}
                  {aiTestResult.model_used ? ` · ${aiTestResult.model_used}` : ''}
                </strong>
                <div>
                  {aiTestResult.ok
                    ? aiTestResult.summary
                    : (lang === 'ar' ? (aiTestResult.message_ar || aiTestResult.ai_status) : (aiTestResult.message_en || aiTestResult.ai_status))}
                </div>
              </div>
            )}
          </div>

          <div className="card stack-sm" id="admin-change-password-card">
            <h3>{t('changePasswordHeading')}</h3>
            <p className="small muted">{t('changePasswordDesc')}</p>
            {pwMsg && <div className="alert alert-success small">{pwMsg}</div>}
            {pwErr && <div className="alert alert-warn small">{pwErr}</div>}
            <form className="grid-3" onSubmit={changeAdminPassword}>
              <input
                type="password"
                className="input"
                required
                autoComplete="current-password"
                placeholder={t('currentPasswordLabel')}
                value={pwForm.current_password}
                onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })}
              />
              <input
                type="password"
                className="input"
                required
                minLength={8}
                autoComplete="new-password"
                placeholder={t('newPasswordLabel')}
                value={pwForm.new_password}
                onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })}
              />
              <button type="submit" className="btn btn-primary">{t('changePasswordBtn')}</button>
            </form>
          </div>
        </div>
      )}

      {tab === 'imports' && (
        <div className="stack-md">
          <div className="card stack-sm">
            <h3>{lang === 'ar' ? 'استيراد بيانات CSV / Excel' : 'CSV / Excel Data Importer'}</h3>
            <div className="row">
              {['vehicles', 'spare_parts', 'supplier_offers', 'service_centers'].map((tp) => (
                <a key={tp} className="btn btn-outline btn-sm" href={`/api/imports/templates/${tp}?format=csv`}>
                  <Download size={13} /> {tp} (CSV)
                </a>
              ))}
              {['vehicles', 'spare_parts', 'supplier_offers'].map((tp) => (
                <a key={`${tp}-x`} className="btn btn-outline btn-sm" href={`/api/imports/templates/${tp}?format=xlsx`}>
                  <Download size={13} /> {tp} (XLSX)
                </a>
              ))}
            </div>
            <form className="filters-bar" style={{ marginTop: 10, marginBottom: 0 }} onSubmit={handleImportUpload}>
              <select className="select" value={uploadForm.target_type} onChange={(e) => setUploadForm({ ...uploadForm, target_type: e.target.value })}>
                <option value="vehicles">vehicles</option>
                <option value="spare_parts">spare_parts</option>
                <option value="supplier_offers">supplier_offers</option>
                <option value="service_centers">service_centers</option>
              </select>
              <input className="input" required placeholder={t('sourceLabel')} value={uploadForm.data_source} onChange={(e) => setUploadForm({ ...uploadForm, data_source: e.target.value })} />
              <input type="file" accept=".csv,.xlsx,.xls" className="input" required onChange={(e) => setUploadForm({ ...uploadForm, file: e.target.files?.[0] || null })} />
              <button type="submit" className="btn btn-primary"><Upload size={15} /> {t('uploadFile')}</button>
            </form>
          </div>

          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>ID</th><th>Type</th><th>File</th><th>Source</th><th>Total</th><th>Dup</th><th>Err</th><th>Status</th><th>{t('actions')}</th></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>#{b.id}</td>
                    <td>{b.target_type}</td>
                    <td className="small">{b.file_name}</td>
                    <td className="small muted">{b.data_source}</td>
                    <td>{b.total_rows}</td>
                    <td>{b.duplicate_rows}</td>
                    <td>{b.error_rows}</td>
                    <td><span className={`badge ${b.status === 'approved' ? 'badge-green' : b.status === 'rejected' ? 'badge-red' : 'badge-amber'}`}>{b.status}</span></td>
                    <td><button type="button" className="btn btn-outline btn-sm" onClick={() => openBatch(b.id)}>{t('viewDetails')}</button></td>
                  </tr>
                ))}
                {batches.length === 0 && <tr><td colSpan={9} style={{ textAlign: 'center' }} className="muted">{t('noResults')}</td></tr>}
              </tbody>
            </table>
          </div>

          {batchDetail && (
            <div className="card stack-sm">
              <div className="row-between">
                <h3>Batch #{batchDetail.batch.id} — {batchDetail.batch.file_name}</h3>
                {batchDetail.batch.status === 'pending_review' && (
                  <div className="row">
                    <button type="button" className="btn btn-success btn-sm" onClick={() => reviewBatch(batchDetail.batch.id, 'approve', 'skip')}><Check size={14} /> {t('approveBatch')} ({t('skipDuplicates')})</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => reviewBatch(batchDetail.batch.id, 'approve', 'update_existing')}>{t('approveBatch')} ({t('updateDuplicates')})</button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={() => reviewBatch(batchDetail.batch.id, 'reject')}><X size={14} /> {t('rejectBatch')}</button>
                  </div>
                )}
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Row</th><th>Status</th><th>Errors / Missing</th><th>Duplicate Ref</th></tr></thead>
                  <tbody>
                    {batchDetail.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.row_number}</td>
                        <td><span className={`badge ${r.validation_status === 'error' ? 'badge-red' : r.validation_status === 'duplicate' ? 'badge-amber' : 'badge-green'}`}>{r.validation_status}</span></td>
                        <td className="small">{r.errors.join('; ') || r.missing_fields.join(', ') || 'OK'}</td>
                        <td className="small mono">{r.duplicate_of_ref || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'verifications' && (
        <div className="stack-md">
          <div className="card stack-sm">
            <h3>{lang === 'ar' ? 'الموردون' : 'Suppliers'} ({businesses.suppliers.length})</h3>
            {businesses.suppliers.length === 0 ? <p className="small muted">{t('noResults')}</p> : businesses.suppliers.map((s) => (
              <div key={s.id} className="spec-cell row-between">
                <div><strong>{s.business_name_en}</strong> ({s.governorate}) — <span className="badge badge-slate">{t(s.verification_status)}</span></div>
                <div className="row">
                  <button type="button" className="btn btn-success btn-sm" onClick={() => verifySupplier(s.id, 'verified')}>{t('verify')}</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => verifySupplier(s.id, 'rejected')}>{t('reject')}</button>
                </div>
              </div>
            ))}
          </div>
          <div className="card stack-sm">
            <h3>{lang === 'ar' ? 'مراكز الصيانة' : 'Service Centers'} ({businesses.service_centers.length})</h3>
            {businesses.service_centers.length === 0 ? <p className="small muted">{t('noResults')}</p> : businesses.service_centers.map((c) => (
              <div key={c.id} className="spec-cell row-between">
                <div><strong>{c.name_en}</strong> ({c.governorate}) — <span className="badge badge-slate">{t(c.verification_status)}</span></div>
                <div className="row">
                  <button type="button" className="btn btn-success btn-sm" onClick={() => verifyCenter(c.id, 'verified')}>{t('verify')}</button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => verifyCenter(c.id, 'rejected')}>{t('reject')}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>ID</th><th>{t('fullName')}</th><th>{t('email')}</th><th>Role</th><th>{t('status')}</th><th>{t('actions')}</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td>{u.full_name}</td>
                  <td className="mono small">{u.email}</td>
                  <td><span className="badge badge-primary">{u.role}</span></td>
                  <td><span className={`badge ${u.is_active ? 'badge-green' : 'badge-red'}`}>{u.is_active ? 'active' : 'disabled'}</span></td>
                  <td><button type="button" className="btn btn-outline btn-sm" onClick={() => toggleUser(u.id, u.is_active)}>{u.is_active ? t('suspend') : t('verify')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'prices' && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t('oemNumber')}</th><th>{t('supplier')}</th><th>{t('priceEgp')}</th><th>{t('availability')}</th><th>{t('lastUpdated')}</th></tr></thead>
            <tbody>
              {priceOffers.map((o) => (
                <tr key={o.id}>
                  <td className="mono">{o.oem_number}</td>
                  <td>{o.supplier_name_en} ({o.supplier_status})</td>
                  <td>{o.price_egp != null ? formatEgp(o.price_egp, lang) : t('priceUnavailable')}</td>
                  <td>{t(o.stock_status)}</td>
                  <td className="small muted">{formatDate(o.last_price_update, lang)}</td>
                </tr>
              ))}
              {priceOffers.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center' }} className="muted">{t('noResults')}</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'complaints' && (
        complaints.length === 0 ? <div className="empty-state">{t('noResults')}</div> : (
          <div className="stack-sm">
            {complaints.map((c) => (
              <div key={c.id} className="card"><strong>{c.subject}</strong> — {c.status}<p className="small muted">{c.details}</p></div>
            ))}
          </div>
        )
      )}

      {tab === 'feeds' && (
        <div className="stack-md">
          <form className="card stack-sm" onSubmit={createFeed}>
            <h3>{lang === 'ar' ? 'إنشاء مفتاح API لتغذية مورد مصرح' : 'Create Authorized Supplier Feed Key'}</h3>
            <div className="grid-3">
              <input className="input" required placeholder="Feed name" value={feedForm.feed_name} onChange={(e) => setFeedForm({ ...feedForm, feed_name: e.target.value })} />
              <input className="input" placeholder="Endpoint URL (optional)" value={feedForm.endpoint_url} onChange={(e) => setFeedForm({ ...feedForm, endpoint_url: e.target.value })} />
              <button type="submit" className="btn btn-primary"><KeyRound size={15} /> Create Key</button>
            </div>
            {newApiKey && (
              <div className="alert alert-success small mono" style={{ wordBreak: 'break-all' }}>
                Save now (shown once): {newApiKey}
              </div>
            )}
          </form>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Name</th><th>Key Prefix</th><th>Last Sync</th><th>Status</th><th>{t('actions')}</th></tr></thead>
              <tbody>
                {feeds.map((f) => (
                  <tr key={f.id}>
                    <td>{f.feed_name}</td>
                    <td className="mono">{f.api_key_prefix}...</td>
                    <td className="small muted">{f.last_sync_at || '—'}</td>
                    <td className="small">{f.last_sync_status || 'ready'}</td>
                    <td><button type="button" className="btn btn-danger btn-sm" onClick={() => deleteFeed(f.id)}><Trash2 size={14} /></button></td>
                  </tr>
                ))}
                {feeds.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center' }} className="muted">{t('noResults')}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
