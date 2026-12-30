import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Bookmark, MessageSquare, ShieldCheck, X, AlertCircle, Navigation, Phone } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest, formatEgp, formatDate } from '../api/client';

export default function PartsPage() {
  const { lang, t, user } = useApp();
  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [models, setModels] = useState([]);
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    q: searchParams.get('q') || '',
    category: searchParams.get('category') || '',
    brand_id: searchParams.get('brand_id') || '',
    model_id: searchParams.get('model_id') || '',
    year: '',
    classification: '',
    availability: 'all',
    max_price: '',
    sort: 'name',
  });

  const [selected, setSelected] = useState(null);
  const [selectedLoading, setSelectedLoading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [inquiryForm, setInquiryForm] = useState({ supplier_id: '', offer_id: '', message: '', vehicle_summary: '' });

  useEffect(() => {
    apiRequest('/parts/categories').then((d) => setCategories(d.categories || [])).catch(() => {});
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const qs = filters.brand_id ? `?brand_id=${filters.brand_id}` : '';
    apiRequest(`/vehicles/models${qs}`).then((d) => setModels(d.models || [])).catch(() => {});
  }, [filters.brand_id]);

  const loadParts = async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => {
        if (v && v !== 'all') sp.set(k, v);
      });
      const d = await apiRequest(`/parts?${sp.toString()}`);
      setParts(d.parts || []);
    } catch {
      setParts([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadParts();
  }, [filters.category, filters.brand_id, filters.model_id, filters.year, filters.classification, filters.availability, filters.sort]);

  const openPart = async (partId) => {
    setSelectedLoading(true);
    setFeedback('');
    try {
      const d = await apiRequest(`/parts/${partId}`);
      setSelected(d);
    } catch {
      setSelected(null);
    } finally {
      setSelectedLoading(false);
    }
  };

  const handleSavePart = async (partId) => {
    if (!user) return setFeedback(t('loginRequiredNote'));
    try {
      await apiRequest('/parts/saved', { method: 'POST', body: { spare_part_id: partId } });
      setFeedback(t('partSaved'));
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleInquiry = async (e) => {
    e.preventDefault();
    if (!user) return setFeedback(t('loginRequiredNote'));
    try {
      await apiRequest('/inquiries', {
        method: 'POST',
        body: {
          supplier_id: Number(inquiryForm.supplier_id),
          offer_id: inquiryForm.offer_id ? Number(inquiryForm.offer_id) : null,
          spare_part_id: selected.part.id,
          vehicle_summary: inquiryForm.vehicle_summary,
          message: inquiryForm.message,
        },
      });
      setInquiryForm({ supplier_id: '', offer_id: '', message: '', vehicle_summary: '' });
      setFeedback(t('inquirySent'));
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const classBadge = (cls) => {
    const map = { original: 'badge-green', oem: 'badge-primary', aftermarket: 'badge-slate', used: 'badge-amber' };
    return map[cls] || 'badge-slate';
  };

  const stockBadge = (st) => {
    const map = { in_stock: 'badge-green', low_stock: 'badge-amber', out_of_stock: 'badge-red', on_order: 'badge-primary', unknown: 'badge-slate' };
    return map[st] || 'badge-slate';
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('partsTitle')}</h1>
          <p className="muted">{t('partsSubtitle')}</p>
        </div>
      </div>

      {user?.role === 'supplier' && user?.supplier?.verification_status !== 'verified' && (
        <div className="alert alert-warn row-between" style={{ flexWrap: 'wrap', gap: 10 }} id="parts-pending-supplier-banner">
          <span>{t('pendingSupplierPartsBanner')}</span>
          <Link to="/dashboard/supplier" className="btn btn-outline btn-sm">{t('dashSupplier')}</Link>
        </div>
      )}

      {/* Category Pills (all 13 categories) */}
      <div className="category-pills">
        <button type="button" className={`cat-pill ${!filters.category ? 'active' : ''}`} onClick={() => setFilters({ ...filters, category: '' })}>
          {t('allCategories')}
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`cat-pill ${filters.category === c.slug ? 'active' : ''}`}
            onClick={() => setFilters({ ...filters, category: c.slug })}
          >
            {lang === 'ar' ? c.name_ar : c.name_en} ({c.parts_count})
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="card">
        <form className="filters-bar" style={{ marginBottom: 0 }} onSubmit={(e) => { e.preventDefault(); loadParts(); }}>
          <div className="field" style={{ gridColumn: 'span 2' }}>
            <label className="label">{t('searchBtn')}</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="parts-search-input" className="input" placeholder={t('partsSearchPlaceholder')} value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
              <button type="submit" className="btn btn-primary" id="parts-search-btn"><Search size={16} /></button>
            </div>
          </div>
          <div className="field">
            <label className="label">{t('brand')}</label>
            <select className="select" value={filters.brand_id} onChange={(e) => setFilters({ ...filters, brand_id: e.target.value, model_id: '' })}>
              <option value="">{t('all')}</option>
              {brands.map((b) => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label">{t('model')}</label>
            <select className="select" value={filters.model_id} onChange={(e) => setFilters({ ...filters, model_id: e.target.value })}>
              <option value="">{t('all')}</option>
              {models.map((m) => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label">{t('classification')}</label>
            <select className="select" value={filters.classification} onChange={(e) => setFilters({ ...filters, classification: e.target.value })}>
              <option value="">{t('all')}</option>
              <option value="original">{t('original')}</option>
              <option value="oem">{t('oem')}</option>
              <option value="aftermarket">{t('aftermarket')}</option>
              <option value="used">{t('used')}</option>
            </select>
          </div>
          <div className="field">
            <label className="label">{t('availability')}</label>
            <select className="select" value={filters.availability} onChange={(e) => setFilters({ ...filters, availability: e.target.value })}>
              <option value="all">{t('all')}</option>
              <option value="in_stock">{t('inStockOnly')}</option>
              <option value="priced_only">{t('pricedOnly')}</option>
            </select>
          </div>
          <div className="field">
            <label className="label">{t('maxPriceEgp')}</label>
            <input type="number" className="input" min="0" value={filters.max_price} onChange={(e) => setFilters({ ...filters, max_price: e.target.value })} />
          </div>
          <div className="field">
            <label className="label">{t('sortBy')}</label>
            <select className="select" value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value })}>
              <option value="name">{t('sortName')}</option>
              <option value="price_asc">{t('sortPriceAsc')}</option>
              <option value="price_desc">{t('sortPriceDesc')}</option>
              <option value="updated">{t('sortUpdated')}</option>
            </select>
          </div>
        </form>
      </div>

      {/* Parts Grid */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 40 }}><span className="spinner" /></div>
      ) : parts.length === 0 ? (
        <div className="empty-state">
          <p>{t('noResults')}</p>
          <p className="small muted" style={{ marginTop: 6 }}>{t('dataHonestyNote')}</p>
        </div>
      ) : (
        <div className="grid-3">
          {parts.map((pt) => {
            const priceLabel = formatEgp(pt.lowest_price_egp, lang);
            return (
              <div key={pt.id} className="card card-interactive stack-sm" onClick={() => openPart(pt.id)}>
                <div className="row-between">
                  <span className={`badge ${classBadge(pt.classification)}`}>{t(pt.classification)}</span>
                  <span className="small muted">{lang === 'ar' ? pt.category_name_ar : pt.category_name_en}</span>
                </div>
                <h3>{lang === 'ar' ? pt.name_ar : pt.name_en}</h3>
                <div className="small muted">
                  {t('oemNumber')}: <strong className="mono">{pt.oem_number || '—'}</strong>
                </div>
                <div className="small muted">{pt.manufacturer_brand || '—'}</div>
                {pt.compatible_preview?.length > 0 && (
                  <div className="row" style={{ gap: 5 }}>
                    {pt.compatible_preview.slice(0, 3).map((cv, i) => (
                      <span key={i} className="badge badge-slate">
                        {lang === 'ar' ? `${cv.brand_ar} ${cv.model_ar || ''}` : `${cv.brand_en} ${cv.model_en || ''}`}
                      </span>
                    ))}
                  </div>
                )}
                <div className="row-between" style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  {priceLabel ? (
                    <div>
                      <div className="price-value">{priceLabel}</div>
                      <div className="small muted">{pt.verified_offers_count} {t('offersCount')}</div>
                    </div>
                  ) : (
                    <span className="price-unavailable">
                      <AlertCircle size={14} /> {t('priceUnavailable')}
                    </span>
                  )}
                  <span className="small" style={{ color: 'var(--primary)', fontWeight: 600 }}>{t('viewDetails')}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Part Detail & Multi-Supplier Comparison Modal */}
      {(selected || selectedLoading) && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            {selectedLoading ? (
              <div style={{ textAlign: 'center', padding: 40 }}><span className="spinner" /></div>
            ) : (
              <div className="stack-md">
                <div className="row-between">
                  <div>
                    <div className="row">
                      <span className={`badge ${classBadge(selected.part.classification)}`}>{t(selected.part.classification)}</span>
                      <span className="small muted">{lang === 'ar' ? selected.part.category_name_ar : selected.part.category_name_en}</span>
                    </div>
                    <h2 style={{ marginTop: 6 }}>{lang === 'ar' ? selected.part.name_ar : selected.part.name_en}</h2>
                    <div className="small muted mono">{t('oemNumber')}: {selected.part.oem_number || '—'} · {selected.part.manufacturer_brand}</div>
                  </div>
                  <div className="row">
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => handleSavePart(selected.part.id)}>
                      <Bookmark size={15} /> {t('savePart')}
                    </button>
                    <button type="button" className="icon-btn" onClick={() => setSelected(null)}><X size={18} /></button>
                  </div>
                </div>

                {feedback && <div className="alert alert-info">{feedback}</div>}

                <p className="secondary small">{lang === 'ar' ? selected.part.description_ar : selected.part.description_en}</p>

                {Object.keys(selected.part.specs || {}).length > 0 && (
                  <div className="specs-grid small">
                    {Object.entries(selected.part.specs).map(([k, v]) => (
                      <div key={k} className="spec-cell">
                        <div className="muted">{k.replace(/_/g, ' ')}</div>
                        <strong>{String(v)}</strong>
                      </div>
                    ))}
                  </div>
                )}

                <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={14} style={{ color: 'var(--green)' }} />
                  {t('sourceLabel')}: {selected.part.source_url ? <a href={selected.part.source_url} target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>{selected.part.data_source}</a> : selected.part.data_source}
                  {' · '}{t('lastUpdated')}: {selected.part.last_verified_at || '—'}
                </div>

                {/* Compatible Vehicles */}
                {selected.compatible_vehicles.length > 0 && (
                  <div>
                    <h3 style={{ marginBottom: 8 }}>{t('compatVehiclesHeading')}</h3>
                    <div className="row" style={{ gap: 6 }}>
                      {selected.compatible_vehicles.map((cv) => (
                        <span key={cv.id} className="badge badge-slate">
                          {lang === 'ar' ? `${cv.brand_name_ar} ${cv.model_name_ar || ''}` : `${cv.brand_name_en} ${cv.model_name_en || ''}`}
                          {cv.generation_code ? ` (${cv.generation_code})` : ''}
                          {cv.year_from ? ` ${cv.year_from}–${cv.year_to || ''}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Supplier's Own Pending Offer Preview */}
                {selected.my_pending_offers?.length > 0 && (
                  <div className="alert alert-warn stack-xs" id="parts-my-pending-offers">
                    <strong>{t('yourPendingOfferHeading')}</strong>
                    <div className="small">{t('yourPendingOfferNote')}</div>
                    <div className="stack-xs" style={{ marginTop: 6 }}>
                      {selected.my_pending_offers.map((po) => (
                        <div key={po.id} className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                          <span className={`badge ${classBadge(po.condition_type)}`}>{t(po.condition_type)}</span>
                          <strong>{po.price_egp != null ? formatEgp(po.price_egp, lang) : t('priceUnavailable')}</strong>
                          <span className={`badge ${stockBadge(po.stock_status)}`}>{t(po.stock_status)}</span>
                          <span className="badge badge-amber">{t('pendingOfferHiddenBadge')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Multi-Supplier Price Comparison */}
                <div>
                  <div className="row-between" style={{ marginBottom: 10 }}>
                    <h3>{t('supplierComparisonTitle')}</h3>
                    {selected.price_comparison.lowest_price_egp != null && (
                      <span className="badge badge-green">
                        {t('lowestPrice')}: {formatEgp(selected.price_comparison.lowest_price_egp, lang)}
                      </span>
                    )}
                  </div>

                  {selected.offers.length === 0 ? (
                    <div className="alert alert-warn">
                      <AlertCircle size={18} />
                      <span>{t('noVerifiedOffers')}</span>
                    </div>
                  ) : (
                    <>
                      {/* Desktop Comparison Table */}
                      <div className="table-wrap desktop-only">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>{t('supplier')}</th>
                              <th>{t('classification')}</th>
                              <th>{t('priceEgp')}</th>
                              <th>{t('availability')}</th>
                              <th>{t('warranty')}</th>
                              <th>{t('lastUpdated')}</th>
                              <th>{t('actions')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selected.offers.map((o) => {
                              const telHref = o.supplier_phone ? `tel:${String(o.supplier_phone).replace(/[^\d+]/g, '')}` : '';
                              const hasCoords = o.supplier_latitude != null && o.supplier_longitude != null;
                              const dirHref = hasCoords
                                ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${o.supplier_latitude},${o.supplier_longitude}`)}`
                                : '';
                              return (
                                <tr key={o.id}>
                                  <td>
                                    <strong>{lang === 'ar' ? o.supplier_name_ar : o.supplier_name_en}</strong>
                                    <div className="small muted">
                                      {o.supplier_governorate}
                                      {telHref ? (
                                        <> · <a href={telHref} dir="ltr" style={{ color: 'var(--primary)' }}><Phone size={12} style={{ verticalAlign: 'middle' }} /> {o.supplier_phone}</a></>
                                      ) : ' · —'}
                                    </div>
                                    {hasCoords && (
                                      <div style={{ marginTop: 4 }}>
                                        <a href={dirHref} target="_blank" rel="noopener noreferrer" className="small" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                                          <Navigation size={12} style={{ verticalAlign: 'middle' }} /> {t('getDirections')}
                                        </a>
                                      </div>
                                    )}
                                  </td>
                                  <td><span className={`badge ${classBadge(o.condition_type)}`}>{t(o.condition_type)}</span></td>
                                  <td>{o.price_egp != null ? <span className="price-value">{formatEgp(o.price_egp, lang)}</span> : <span className="price-unavailable">{t('priceUnavailable')}</span>}</td>
                                  <td><span className={`badge ${stockBadge(o.stock_status)}`}>{t(o.stock_status)}</span></td>
                                  <td className="small">{(lang === 'ar' ? o.warranty_ar : o.warranty_en) || '—'}</td>
                                  <td className="small muted">{formatDate(o.last_price_update, lang)}</td>
                                  <td>
                                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setInquiryForm({ ...inquiryForm, supplier_id: o.supplier_id, offer_id: o.id })}>
                                      <MessageSquare size={14} /> {t('sendInquiry')}
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile Comparison Cards */}
                      <div className="mobile-only stack-sm">
                        {selected.offers.map((o) => {
                          const telHref = o.supplier_phone ? `tel:${String(o.supplier_phone).replace(/[^\d+]/g, '')}` : '';
                          const hasCoords = o.supplier_latitude != null && o.supplier_longitude != null;
                          const dirHref = hasCoords
                            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${o.supplier_latitude},${o.supplier_longitude}`)}`
                            : '';
                          return (
                            <div key={o.id} className="card" style={{ background: 'var(--surface-elevated)' }}>
                              <div className="row-between">
                                <strong>{lang === 'ar' ? o.supplier_name_ar : o.supplier_name_en}</strong>
                                <span className={`badge ${classBadge(o.condition_type)}`}>{t(o.condition_type)}</span>
                              </div>
                              <div className="row-between" style={{ marginTop: 8 }}>
                                {o.price_egp != null ? <span className="price-value">{formatEgp(o.price_egp, lang)}</span> : <span className="price-unavailable">{t('priceUnavailable')}</span>}
                                <span className={`badge ${stockBadge(o.stock_status)}`}>{t(o.stock_status)}</span>
                              </div>
                              <div className="small muted" style={{ marginTop: 6 }}>
                                {o.supplier_governorate}
                                {telHref ? <> · <a href={telHref} dir="ltr" style={{ color: 'var(--primary)' }}>{o.supplier_phone}</a></> : ' · —'}
                                {' · '}{formatDate(o.last_price_update, lang)}
                              </div>
                              <div className="row" style={{ marginTop: 8, gap: 8 }}>
                                <button type="button" className="btn btn-outline btn-sm" style={{ flex: 1 }} onClick={() => setInquiryForm({ ...inquiryForm, supplier_id: o.supplier_id, offer_id: o.id })}>
                                  <MessageSquare size={14} /> {t('sendInquiry')}
                                </button>
                                {hasCoords && (
                                  <a href={dirHref} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
                                    <Navigation size={14} /> {t('getDirections')}
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                {/* Inquiry Form when supplier selected */}
                {inquiryForm.supplier_id && (
                  <form className="card stack-sm" style={{ background: 'var(--surface-elevated)' }} onSubmit={handleInquiry}>
                    <h4>{t('sendInquiry')}</h4>
                    <input className="input" placeholder={t('vehicleLabelInput')} value={inquiryForm.vehicle_summary} onChange={(e) => setInquiryForm({ ...inquiryForm, vehicle_summary: e.target.value })} />
                    <textarea className="textarea" required placeholder={lang === 'ar' ? 'اكتب سؤالك عن التوافق أو التوصيل أو السعر...' : 'Ask about VIN compatibility, delivery, or stock...'} value={inquiryForm.message} onChange={(e) => setInquiryForm({ ...inquiryForm, message: e.target.value })} />
                    <div className="row">
                      <button type="submit" className="btn btn-primary btn-sm">{t('submit')}</button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setInquiryForm({ supplier_id: '', offer_id: '', message: '', vehicle_summary: '' })}>{t('cancel')}</button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
