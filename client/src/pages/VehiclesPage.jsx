import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, ShieldCheck, AlertTriangle, PackageSearch, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';

export default function VehiclesPage() {
  const { lang, t } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [trims, setTrims] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    brand_id: searchParams.get('brand_id') || '',
    model_id: '',
    region: '',
    year: '',
    fuel_type: '',
    transmission_type: '',
    q: '',
  });

  const [vinInput, setVinInput] = useState('');
  const [vinResult, setVinResult] = useState(null);
  const [vinError, setVinError] = useState('');

  const [detail, setDetail] = useState(null);
  const [detailTab, setDetailTab] = useState('specs');
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = filters.brand_id ? `?brand_id=${filters.brand_id}` : '';
    apiRequest(`/vehicles/models${qs}`).then((d) => setModels(d.models || [])).catch(() => {});
  }, [filters.brand_id]);

  const loadTrims = async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => { if (v) sp.set(k, v); });
      const d = await apiRequest(`/vehicles/trims?${sp.toString()}`);
      setTrims(d.trims || []);
    } catch {
      setTrims([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTrims();
  }, [filters.brand_id, filters.model_id, filters.region, filters.year, filters.fuel_type, filters.transmission_type]);

  const openModelDetail = async (modelId) => {
    setDetailLoading(true);
    setDetailTab('specs');
    try {
      const d = await apiRequest(`/vehicles/models/${modelId}`);
      setDetail(d);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const decodeVin = async (e) => {
    e.preventDefault();
    setVinError('');
    setVinResult(null);
    if (!vinInput.trim()) return;
    try {
      const d = await apiRequest(`/vehicles/vin/${encodeURIComponent(vinInput.trim())}`);
      setVinResult(d);
    } catch (err) {
      setVinError(lang === 'ar' ? (err.data?.error_ar || err.message) : err.message);
    }
  };

  const nv = (val, suffix = '') => (val !== null && val !== undefined && val !== '' ? `${val}${suffix}` : t('notVerifiedYet'));

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('vehiclesTitle')}</h1>
          <p className="muted">{t('vehiclesSubtitle')}</p>
        </div>
      </div>

      {/* VIN / WMI Decoder */}
      <div className="card">
        <h3>{t('vinLookupTitle')}</h3>
        <p className="small muted" style={{ marginTop: 4 }}>{t('vinLookupHint')}</p>
        <form className="search-bar" style={{ marginTop: 12 }} onSubmit={decodeVin}>
          <input
            id="vin-input"
            className="input mono"
            placeholder="e.g., NMT / JTD / KMH / WBA / 17-char VIN"
            value={vinInput}
            onChange={(e) => setVinInput(e.target.value)}
            maxLength={17}
          />
          <button type="submit" className="btn btn-outline" id="vin-decode-btn">{t('vinDecodeBtn')}</button>
        </form>
        {vinError && <div className="alert alert-error" style={{ marginTop: 10 }}>{vinError}</div>}
        {vinResult && (
          <div className="alert alert-info" style={{ marginTop: 10, flexDirection: 'column', gap: 6 }}>
            <div>
              <strong>WMI: <span className="mono">{vinResult.wmi}</span></strong>
              {' · '}
              {vinResult.matched_brand
                ? (lang === 'ar' ? vinResult.matched_brand.name_ar : vinResult.matched_brand.name_en)
                : t('notVerifiedYet')}
              {vinResult.possible_model_years?.length > 0 && (
                <span> · {t('year')}: {vinResult.possible_model_years.join(' / ')}</span>
              )}
            </div>
            <div className="small">{lang === 'ar' ? vinResult.disclaimer_ar : vinResult.disclaimer_en}</div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="card">
        <div className="filters-bar" style={{ marginBottom: 10 }}>
          <div className="field">
            <label className="label">{t('brand')}</label>
            <select
              id="veh-filter-brand"
              className="select"
              value={filters.brand_id}
              onChange={(e) => {
                setFilters({ ...filters, brand_id: e.target.value, model_id: '' });
                setSearchParams(e.target.value ? { brand_id: e.target.value } : {});
              }}
            >
              <option value="">{t('all')}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label">{t('model')}</label>
            <select id="veh-filter-model" className="select" value={filters.model_id} onChange={(e) => setFilters({ ...filters, model_id: e.target.value })}>
              <option value="">{t('all')}</option>
              {models.map((m) => <option key={m.id} value={m.id}>{lang === 'ar' ? `${m.brand_name_ar} ${m.name_ar}` : `${m.brand_name_en} ${m.name_en}`}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label">{t('region')}</label>
            <select className="select" value={filters.region} onChange={(e) => setFilters({ ...filters, region: e.target.value })}>
              <option value="">{t('all')}</option>
              <option value="Japanese">{lang === 'ar' ? 'ياباني' : 'Japanese'}</option>
              <option value="Korean">{lang === 'ar' ? 'كوري' : 'Korean'}</option>
              <option value="Chinese">{lang === 'ar' ? 'صيني' : 'Chinese'}</option>
              <option value="European">{lang === 'ar' ? 'أوروبي' : 'European'}</option>
              <option value="American">{lang === 'ar' ? 'أمريكي' : 'American'}</option>
            </select>
          </div>
          <div className="field">
            <label className="label">{t('year')}</label>
            <input type="number" className="input" placeholder="2023" min="1990" max="2030" value={filters.year} onChange={(e) => setFilters({ ...filters, year: e.target.value })} />
          </div>
          <div className="field">
            <label className="label">{t('fuelType')}</label>
            <select className="select" value={filters.fuel_type} onChange={(e) => setFilters({ ...filters, fuel_type: e.target.value })}>
              <option value="">{t('all')}</option>
              <option value="Petrol">{lang === 'ar' ? 'بنزين' : 'Petrol'}</option>
              <option value="Hybrid">{lang === 'ar' ? 'هايبرد' : 'Hybrid'}</option>
              <option value="Electric">{lang === 'ar' ? 'كهرباء' : 'Electric'}</option>
              <option value="Diesel">{lang === 'ar' ? 'ديزل' : 'Diesel'}</option>
            </select>
          </div>
          <div className="field">
            <label className="label">{t('transmission')}</label>
            <select className="select" value={filters.transmission_type} onChange={(e) => setFilters({ ...filters, transmission_type: e.target.value })}>
              <option value="">{t('all')}</option>
              <option value="CVT">CVT</option>
              <option value="Automatic">{lang === 'ar' ? 'أوتوماتيك' : 'Automatic'}</option>
              <option value="Dual-Clutch (DCT)">DCT</option>
              <option value="Manual">{lang === 'ar' ? 'مانيوال' : 'Manual'}</option>
              <option value="e-CVT">e-CVT</option>
            </select>
          </div>
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label className="label">{t('searchBtn')}</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" placeholder={lang === 'ar' ? 'Corolla, CN7, N17, EA211...' : 'Corolla, CN7, N17, EA211...'} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
              <button type="button" className="btn btn-primary" onClick={loadTrims}><Search size={16} /></button>
              <button type="button" className="btn btn-outline" onClick={() => setFilters({ brand_id: '', model_id: '', region: '', year: '', fuel_type: '', transmission_type: '', q: '' })}>{t('clearFilters')}</button>
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}><span className="spinner" /></div>
      ) : trims.length === 0 ? (
        <div className="empty-state">{t('noResults')}</div>
      ) : (
        <div className="grid-3">
          {trims.map((tr) => (
            <div key={tr.id} className="card card-interactive stack-sm" onClick={() => openModelDetail(tr.model_id)}>
              <div className="row-between">
                <span className="badge badge-primary">{lang === 'ar' ? tr.brand_name_ar : tr.brand_name_en}</span>
                <span className="small muted mono">{tr.year_from}–{tr.year_to || (lang === 'ar' ? 'الحالي' : 'Present')}</span>
              </div>
              <h3>{lang === 'ar' ? `${tr.model_name_ar} — ${tr.trim_name_ar}` : `${tr.model_name_en} — ${tr.trim_name_en}`}</h3>
              <div className="row small muted">
                {tr.generation_code && <span className="badge badge-slate mono">{tr.generation_code}</span>}
                <span>{tr.transmission_type || t('notVerifiedYet')}</span>
                <span>·</span>
                <span>{tr.fuel_type || '—'}</span>
              </div>
              <div className="specs-grid small" style={{ marginTop: 6 }}>
                <div className="spec-cell">
                  <div className="muted">{t('horsepower')}</div>
                  <strong>{tr.horsepower_hp ? `${tr.horsepower_hp} hp` : t('notVerifiedYet')}</strong>
                </div>
                <div className="spec-cell">
                  <div className="muted">{t('torque')}</div>
                  <strong>{tr.torque_nm ? `${tr.torque_nm} Nm` : t('notVerifiedYet')}</strong>
                </div>
              </div>
              <div className="row-between small" style={{ marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ShieldCheck size={14} style={{ color: 'var(--green)' }} /> {tr.data_source}
                </span>
                <span style={{ color: 'var(--primary)', fontWeight: 600 }}>{t('viewDetails')}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Vehicle Detail Modal */}
      {(detail || detailLoading) && (
        <div className="modal-backdrop" onClick={() => setDetail(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            {detailLoading ? (
              <div style={{ textAlign: 'center', padding: 40 }}><span className="spinner" /></div>
            ) : (
              <div className="stack-md">
                <div className="row-between">
                  <div>
                    <span className="badge badge-primary">{lang === 'ar' ? detail.model.brand_name_ar : detail.model.brand_name_en}</span>
                    <h2 style={{ marginTop: 6 }}>{lang === 'ar' ? detail.model.name_ar : detail.model.name_en}</h2>
                    <div className="small muted">
                      {lang === 'ar' ? detail.model.egypt_authorized_agent_ar : detail.model.egypt_authorized_agent_en}
                    </div>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => setDetail(null)}><X size={18} /></button>
                </div>

                <div className="tabs">
                  <button type="button" className={`tab-btn ${detailTab === 'specs' ? 'active' : ''}`} onClick={() => setDetailTab('specs')}>{t('specsTab')}</button>
                  <button type="button" className={`tab-btn ${detailTab === 'problems' ? 'active' : ''}`} onClick={() => setDetailTab('problems')}>{t('problemsTab')} ({detail.common_problems.length})</button>
                  <button type="button" className={`tab-btn ${detailTab === 'parts' ? 'active' : ''}`} onClick={() => setDetailTab('parts')}>{t('compatPartsTab')} ({detail.compatible_parts.length})</button>
                </div>

                {detailTab === 'specs' && (
                  <div className="stack-md">
                    {detail.trims.map((tr) => (
                      <div key={tr.id} className="card" style={{ background: 'var(--surface-elevated)' }}>
                        <div className="row-between" style={{ marginBottom: 10 }}>
                          <strong>{lang === 'ar' ? tr.trim_name_ar : tr.trim_name_en}</strong>
                          <span className="small mono muted">{tr.generation_code} · {tr.year_from}–{tr.year_to || 'Now'}</span>
                        </div>
                        <div className="specs-grid small">
                          <div className="spec-cell"><div className="muted">{t('engineCode')}</div><strong>{nv(tr.engine_code)}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('displacement')}</div><strong>{nv(tr.displacement_cc, ' cc')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('horsepower')}</div><strong>{nv(tr.horsepower_hp, ' hp')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('torque')}</div><strong>{nv(tr.torque_nm, ' Nm')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('transmission')}</div><strong>{nv(tr.transmission_type)}{tr.transmission_gears ? ` (${tr.transmission_gears})` : ''}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('drivetrain')}</div><strong>{nv(tr.drivetrain)}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('dimensions')}</div><strong>{tr.length_mm && tr.width_mm && tr.height_mm ? `${tr.length_mm}×${tr.width_mm}×${tr.height_mm} mm` : t('notVerifiedYet')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('trunk')}</div><strong>{nv(tr.trunk_capacity_l, ' L')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('fuelTank')}</div><strong>{nv(tr.fuel_tank_l, ' L')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('fuelConsumption')}</div><strong>{nv(tr.fuel_consumption_l_100km, ' L/100km')}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('tireSize')}</div><strong>{nv(tr.tire_size_front)}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('batterySpec')}</div><strong>{nv(tr.battery_spec)}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('seats')}</div><strong>{nv(tr.seats)}</strong></div>
                          <div className="spec-cell"><div className="muted">{t('airbags')}</div><strong>{nv(tr.airbags_count)}</strong></div>
                        </div>
                        <div className="small muted" style={{ marginTop: 8 }}>
                          {t('sourceLabel')}: {tr.source_url ? <a href={tr.source_url} target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>{tr.data_source}</a> : tr.data_source}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {detailTab === 'problems' && (
                  <div className="stack-sm">
                    {detail.common_problems.length === 0 ? (
                      <div className="empty-state">{t('notVerifiedYet')}</div>
                    ) : detail.common_problems.map((p) => (
                      <div key={p.id} className="card stack-sm">
                        <div className="row-between">
                          <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <AlertTriangle size={16} style={{ color: p.severity === 'high' ? 'var(--red)' : 'var(--amber)' }} />
                            {lang === 'ar' ? p.title_ar : p.title_en}
                          </strong>
                          <span className="badge badge-slate">{p.typical_mileage_km}</span>
                        </div>
                        <p className="small secondary">{lang === 'ar' ? p.description_ar : p.description_en}</p>
                        <p className="small" style={{ color: 'var(--primary)' }}>{lang === 'ar' ? p.maintenance_advice_ar : p.maintenance_advice_en}</p>
                        <div className="small muted">{t('sourceLabel')}: {p.data_source}</div>
                      </div>
                    ))}
                  </div>
                )}

                {detailTab === 'parts' && (
                  <div className="stack-sm">
                    {detail.compatible_parts.length === 0 ? (
                      <div className="empty-state">{t('noResults')}</div>
                    ) : detail.compatible_parts.map((pt) => (
                      <Link key={pt.id} to={`/parts?q=${encodeURIComponent(pt.oem_number || pt.name_en)}`} className="card card-interactive row-between">
                        <div>
                          <strong>{lang === 'ar' ? pt.name_ar : pt.name_en}</strong>
                          <div className="small muted mono">{pt.oem_number} · {t(pt.classification)}</div>
                        </div>
                        <span className="price-unavailable"><PackageSearch size={14} /> {t('viewDetails')}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
