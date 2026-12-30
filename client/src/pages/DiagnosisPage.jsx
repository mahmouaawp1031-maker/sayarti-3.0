import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Wrench,
  PackageSearch,
  Info,
  Clock,
  ClipboardCheck,
  SearchCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';

export default function DiagnosisPage() {
  const { lang, t, user } = useApp();
  const [status, setStatus] = useState(null);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [trims, setTrims] = useState([]);
  const [categories, setCategories] = useState([]);
  const [myCars, setMyCars] = useState([]);

  const [form, setForm] = useState({
    customer_car_id: '',
    brand_id: '',
    model_id: '',
    trim_id: '',
    year: '',
    symptoms: '',
    dtc_codes: '',
    mileage_km: '',
    vehicle_notes: '',
  });
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [rateLimitNotice, setRateLimitNotice] = useState('');

  useEffect(() => {
    apiRequest('/diagnosis/status').then(setStatus).catch(() => {});
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
    apiRequest('/parts/categories').then((d) => setCategories(d.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) {
      setMyCars([]);
      return;
    }
    apiRequest('/maintenance/my-cars').then((d) => setMyCars(d.cars || [])).catch(() => setMyCars([]));
  }, [user]);

  useEffect(() => {
    if (!form.brand_id) {
      setModels([]);
      return;
    }
    apiRequest(`/vehicles/models?brand_id=${form.brand_id}`).then((d) => setModels(d.models || [])).catch(() => {});
  }, [form.brand_id]);

  useEffect(() => {
    if (!form.model_id) {
      setTrims([]);
      return;
    }
    apiRequest(`/vehicles/trims?model_id=${form.model_id}&limit=100`).then((d) => setTrims(d.trims || [])).catch(() => setTrims([]));
  }, [form.model_id]);

  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach((c) => {
      map[c.slug] = lang === 'ar' ? c.name_ar : c.name_en;
    });
    return map;
  }, [categories, lang]);

  const handleSavedCarChange = (carId) => {
    const selected = myCars.find((c) => String(c.id) === String(carId));
    if (!selected) {
      setForm((prev) => ({ ...prev, customer_car_id: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      customer_car_id: String(selected.id),
      brand_id: selected.brand_id ? String(selected.brand_id) : '',
      model_id: selected.model_id ? String(selected.model_id) : '',
      trim_id: selected.trim_id ? String(selected.trim_id) : '',
      year: selected.year ? String(selected.year) : '',
      mileage_km: selected.current_mileage_km != null ? String(selected.current_mileage_km) : '',
    }));
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    setError('');
    setRateLimitNotice('');
    setResult(null);
    setSubmitting(true);
    try {
      const d = await apiRequest('/diagnosis/analyze', {
        method: 'POST',
        body: {
          ...form,
          obd_codes: form.dtc_codes,
          lang,
        },
      });
      setResult(d);
    } catch (err) {
      const localized = lang === 'ar' ? (err.data?.error_ar || err.message) : (err.data?.error || err.message);
      if (err.status === 429 || err.data?.ai_status === 'rate_limited') {
        setRateLimitNotice(localized);
      } else {
        setError(localized);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const urgencyMeta = (u) => {
    if (u === 'critical') return { label: t('urgencyCritical'), cls: 'badge-red' };
    if (u === 'high') return { label: t('urgencyHigh'), cls: 'badge-red' };
    if (u === 'medium') return { label: t('urgencyMedium'), cls: 'badge-amber' };
    return { label: t('urgencyLow'), cls: 'badge-green' };
  };

  const safetyMeta = (s) => {
    if (s === 'tow_recommended') return { label: t('driveTow'), cls: 'badge-red' };
    if (s === 'drive_cautiously') return { label: t('driveCaution'), cls: 'badge-amber' };
    return { label: t('driveSafe'), cls: 'badge-green' };
  };

  const likelihoodMeta = (l) => {
    if (l === 'high') return { label: t('likelihoodHigh'), cls: 'badge-red' };
    if (l === 'low') return { label: t('likelihoodLow'), cls: 'badge-slate' };
    return { label: t('likelihoodMedium'), cls: 'badge-amber' };
  };

  const aiResult = result?.ai_status === 'completed' ? result.ai_result : null;
  const urgency = aiResult ? urgencyMeta(aiResult.urgency) : null;
  const safety = aiResult ? safetyMeta(aiResult.drive_safety) : null;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('diagnosisTitle')}</h1>
          <p className="muted">{t('diagnosisSubtitle')}</p>
        </div>
        <span className="badge badge-primary" id="ai-tier-badge">
          <Sparkles size={13} /> {t('aiFreeTierBadge')}
        </span>
      </div>

      {/* Honest Server-Side Gemini Free-Tier Status Banner */}
      {status && (
        <div className={`alert ${status.configured ? 'alert-success' : 'alert-warn'}`} id="ai-status-banner">
          {status.configured ? <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 2 }} /> : <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />}
          <div>
            <strong>
              {status.configured ? t('aiConnectedTitle') : t('aiNotConfiguredTitle')}
              {status.model ? ` · ${status.model}` : ''}
            </strong>
            <div className="small" style={{ marginTop: 3 }}>
              {lang === 'ar' ? status.message_ar : status.message_en}
            </div>
            {!status.configured && (
              <div style={{ marginTop: 8 }}>
                {user?.role === 'admin' ? (
                  <Link to="/dashboard/admin?tab=ai" className="btn btn-primary btn-sm">
                    {t('openAdminAiSetup')}
                  </Link>
                ) : (
                  <span className="small muted">
                    {t('adminAiSetupHint')}{' '}
                    <Link to="/login" style={{ textDecoration: 'underline' }}>{t('navLogin')}</Link>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <form className="card stack-md" onSubmit={handleAnalyze}>
        {myCars.length > 0 && (
          <div className="field">
            <label className="label" htmlFor="diagnosis-saved-car">{t('aiSavedCarLabel')}</label>
            <select
              id="diagnosis-saved-car"
              className="select"
              value={form.customer_car_id}
              onChange={(e) => handleSavedCarChange(e.target.value)}
            >
              <option value="">{t('all')}</option>
              {myCars.map((c) => (
                <option key={c.id} value={c.id}>
                  {(lang === 'ar' ? (c.brand_name_ar || c.custom_make) : (c.brand_name_en || c.custom_make)) || ''}{' '}
                  {(lang === 'ar' ? (c.model_name_ar || c.custom_model) : (c.model_name_en || c.custom_model)) || ''}{' '}
                  {c.year || ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid-3">
          <div className="field">
            <label className="label" htmlFor="diagnosis-brand">{t('brand')}</label>
            <select
              id="diagnosis-brand"
              className="select"
              value={form.brand_id}
              onChange={(e) => setForm({ ...form, customer_car_id: '', brand_id: e.target.value, model_id: '', trim_id: '' })}
            >
              <option value="">{t('all')}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="diagnosis-model">{t('model')}</label>
            <select
              id="diagnosis-model"
              className="select"
              value={form.model_id}
              onChange={(e) => setForm({ ...form, customer_car_id: '', model_id: e.target.value, trim_id: '' })}
            >
              <option value="">{t('all')}</option>
              {models.map((m) => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="diagnosis-year">{t('year')}</label>
            <input
              id="diagnosis-year"
              type="number"
              min="1970"
              max="2030"
              className="input"
              placeholder="2022"
              value={form.year}
              onChange={(e) => setForm({ ...form, year: e.target.value })}
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="diagnosis-trim">{t('aiTrimLabel')}</label>
            <select
              id="diagnosis-trim"
              className="select"
              value={form.trim_id}
              disabled={!form.model_id || trims.length === 0}
              onChange={(e) => setForm({ ...form, trim_id: e.target.value })}
            >
              <option value="">{t('all')}</option>
              {trims.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {lang === 'ar' ? tr.trim_name_ar : tr.trim_name_en}
                  {tr.engine_code ? ` (${tr.engine_code})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="diagnosis-mileage">{t('mileageLabel')}</label>
            <input
              id="diagnosis-mileage"
              type="number"
              min="0"
              max="2000000"
              className="input"
              placeholder="60000"
              value={form.mileage_km}
              onChange={(e) => setForm({ ...form, mileage_km: e.target.value })}
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="field">
            <label className="label" htmlFor="diagnosis-dtc">{t('obdLabel')}</label>
            <input
              id="diagnosis-dtc"
              className="input mono"
              dir="ltr"
              placeholder="P0300, P0171"
              value={form.dtc_codes}
              onChange={(e) => setForm({ ...form, dtc_codes: e.target.value })}
            />
            <span className="small muted">{t('obdHelper')}</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="diagnosis-vehicle-notes">{t('aiVehicleNotesLabel')}</label>
            <input
              id="diagnosis-vehicle-notes"
              className="input"
              maxLength={300}
              placeholder={t('aiVehicleNotesPlaceholder')}
              value={form.vehicle_notes}
              onChange={(e) => setForm({ ...form, vehicle_notes: e.target.value })}
            />
          </div>
        </div>

        <div className="field">
          <label className="label" htmlFor="diagnosis-symptoms">{t('symptomsLabel')}</label>
          <textarea
            id="diagnosis-symptoms"
            className="textarea"
            required
            minLength={5}
            maxLength={2000}
            rows={4}
            placeholder={t('symptomsPlaceholder')}
            value={form.symptoms}
            onChange={(e) => setForm({ ...form, symptoms: e.target.value })}
          />
        </div>

        {rateLimitNotice && (
          <div className="alert alert-warn" id="ai-quota-banner">
            <Clock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>{t('aiTempUnavailableTitle')}</strong>
              <div className="small" style={{ marginTop: 3 }}>{rateLimitNotice}</div>
              <div className="small" style={{ marginTop: 3 }}>{t('aiQuotaFallbackNote')}</div>
            </div>
          </div>
        )}

        {error && <div className="alert alert-error" id="diagnosis-form-error">{error}</div>}

        <button type="submit" className="btn btn-primary" disabled={submitting} id="diagnosis-submit-btn">
          <Sparkles size={17} /> {submitting ? t('loading') : t('analyzeBtn')}
        </button>
      </form>

      {result && (
        <div className="stack-md">
          {result.ai_status === 'ai_not_configured' && (
            <div className="alert alert-warn" id="ai-unconfigured-result">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>{t('aiNotConfiguredTitle')}</strong>
                <div className="small" style={{ marginTop: 3 }}>
                  {lang === 'ar' ? (result.user_message_ar || status?.message_ar) : (result.user_message_en || status?.message_en)}
                </div>
              </div>
            </div>
          )}

          {(result.ai_status === 'quota_exceeded' || result.ai_status === 'verification_required') && (
            <div className="alert alert-warn" id="ai-quota-banner">
              <Clock size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>{t('aiTempUnavailableTitle')}</strong>
                <div className="small" style={{ marginTop: 3 }}>
                  {lang === 'ar' ? result.user_message_ar : result.user_message_en}
                </div>
                <div className="small" style={{ marginTop: 3 }}>{t('aiQuotaFallbackNote')}</div>
              </div>
            </div>
          )}

          {(result.ai_status === 'provider_error' || result.ai_status === 'auth_error' || result.ai_status === 'model_not_allowed') && (
            <div className="alert alert-error" id="ai-provider-error">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                {lang === 'ar' ? (result.user_message_ar || result.provider_error) : (result.user_message_en || result.provider_error)}
              </div>
            </div>
          )}

          {aiResult && (
            <div className="card stack-md" id="ai-diagnosis-result">
              <div className="row-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                <div className="stack-xs">
                  <h3>{t('aiResultHeading')}</h3>
                  <span className="small muted mono" dir="ltr">
                    Google Gemini ({t('aiFreeTierBadge')}){result.model_used ? ` · ${result.model_used}` : ''}
                  </span>
                </div>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                  <span className={`badge ${urgency.cls}`}>{t('urgencyLabel')}: {urgency.label}</span>
                  <span className={`badge ${safety.cls}`}>{t('driveSafetyLabel')}: {safety.label}</span>
                </div>
              </div>

              {/* Mandatory clear disclaimer banner */}
              <div className="alert alert-info" id="ai-disclaimer-banner">
                <Info size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>{t('aiDisclaimerHeading')}</strong>
                  <div className="small" style={{ marginTop: 3 }}>
                    {lang === 'ar' ? result.ai_disclaimer_ar : result.ai_disclaimer_en}
                  </div>
                </div>
              </div>

              <p style={{ lineHeight: 1.7 }}>{aiResult.summary}</p>

              {result.dtc_codes?.length > 0 && (
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {result.dtc_codes.map((code) => (
                    <span key={code} className="badge badge-slate mono" dir="ltr">{code}</span>
                  ))}
                </div>
              )}

              {/* Safety Warnings */}
              {aiResult.safety_warnings?.length > 0 && (
                <div className="alert alert-error" style={{ flexDirection: 'column', gap: 6 }} id="ai-safety-warnings">
                  <div className="row" style={{ gap: 7 }}>
                    <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                    <strong>{t('aiSafetyWarnings')}</strong>
                  </div>
                  <ul style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.65 }}>
                    {aiResult.safety_warnings.map((w, idx) => (
                      <li key={idx} className="small">{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Possible Causes */}
              {aiResult.possible_causes?.length > 0 && (
                <div className="stack-sm">
                  <div className="row" style={{ gap: 7 }}>
                    <SearchCheck size={18} style={{ color: 'var(--primary)' }} />
                    <h4>{t('aiPossibleCauses')}</h4>
                  </div>
                  <div className="grid-2">
                    {aiResult.possible_causes.map((c, idx) => {
                      const lm = likelihoodMeta(c.likelihood);
                      return (
                        <div key={idx} className="spec-cell stack-xs">
                          <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                            <strong>{c.title}</strong>
                            <span className={`badge ${lm.cls}`}>{lm.label}</span>
                          </div>
                          {c.explanation && <div className="small secondary" style={{ lineHeight: 1.6 }}>{c.explanation}</div>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Recommended Checks */}
              {aiResult.recommended_checks?.length > 0 && (
                <div className="stack-sm">
                  <div className="row" style={{ gap: 7 }}>
                    <ClipboardCheck size={18} style={{ color: 'var(--primary)' }} />
                    <h4>{t('aiRecommendedChecks')}</h4>
                  </div>
                  <ol style={{ margin: 0, paddingInlineStart: 20, lineHeight: 1.75 }}>
                    {aiResult.recommended_checks.map((chk, idx) => (
                      <li key={idx} className="small secondary">{chk}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Suggested Part Categories */}
              {aiResult.suggested_part_categories?.length > 0 && (
                <div className="stack-xs">
                  <strong className="small">{t('aiSuggestedCategories')}</strong>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    {aiResult.suggested_part_categories.map((slug) => (
                      <Link key={slug} to={`/parts?category=${encodeURIComponent(slug)}`} className="cat-pill">
                        <PackageSearch size={14} /> {categoryMap[slug] || slug}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {aiResult.ai_disclaimer && (
                <div className="small muted" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  {aiResult.ai_disclaimer}
                </div>
              )}
            </div>
          )}

          {result.vehicle_knowledge_base && (
            <div className="card stack-sm" id="kb-reference-card">
              <h3>{t('kbHeading')}</h3>
              <p className="small muted">{lang === 'ar' ? result.vehicle_knowledge_base.disclaimer_ar : result.vehicle_knowledge_base.disclaimer_en}</p>
              {result.vehicle_knowledge_base.common_problems?.length > 0 ? (
                result.vehicle_knowledge_base.common_problems.map((p) => (
                  <div key={p.id} className="spec-cell">
                    <strong>{lang === 'ar' ? p.title_ar : p.title_en}</strong>
                    <div className="small secondary">{lang === 'ar' ? p.description_ar : p.description_en}</div>
                    <div className="small" style={{ color: 'var(--primary)', marginTop: 4 }}>{lang === 'ar' ? p.maintenance_advice_ar : p.maintenance_advice_en}</div>
                  </div>
                ))
              ) : (
                <p className="small muted">{t('notVerifiedYet')}</p>
              )}
              <div className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                <Link to="/maintenance/request" className="btn btn-primary btn-sm"><Wrench size={14} /> {t('navRequest')}</Link>
                <Link to="/parts" className="btn btn-outline btn-sm"><PackageSearch size={14} /> {t('navParts')}</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
