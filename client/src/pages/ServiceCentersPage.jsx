import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Navigation, Phone, Clock, Wrench, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';
import ServiceCenterMap from '../components/ServiceCenterMap';
import { fetchNearbyOsmWorkshops } from '../utils/osmCenters';

const DEFAULT_CAIRO = { lat: 30.0444, lng: 31.2357 };

function safeTelHref(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

export default function ServiceCentersPage() {
  const { lang, t } = useApp();
  const [governorates, setGovernorates] = useState([]);
  const [brands, setBrands] = useState([]);
  const [dbCenters, setDbCenters] = useState([]);
  const [supplierPins, setSupplierPins] = useState([]);
  const [osmCenters, setOsmCenters] = useState([]);
  const [selected, setSelected] = useState(null);
  const [gov, setGov] = useState('');
  const [brand, setBrand] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all'); // all | official | suppliers | osm
  const [showOsm, setShowOsm] = useState(true);
  const [userCoords, setUserCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [osmLoading, setOsmLoading] = useState(false);
  const [osmError, setOsmError] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    apiRequest('/meta/governorates').then((d) => setGovernorates(d.governorates || [])).catch(() => {});
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
  }, []);

  const activeGovObj = useMemo(
    () => governorates.find((g) => g.key === gov) || null,
    [governorates, gov]
  );

  const searchOrigin = useMemo(() => {
    if (userCoords) return userCoords;
    if (activeGovObj?.lat != null && activeGovObj?.lng != null) {
      return { lat: Number(activeGovObj.lat), lng: Number(activeGovObj.lng) };
    }
    return DEFAULT_CAIRO;
  }, [userCoords, activeGovObj]);

  const loadDbCenters = useCallback(async (coords = userCoords) => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (gov) sp.set('governorate', gov);
      if (brand) sp.set('brand', brand);
      if (coords) {
        sp.set('lat', coords.lat);
        sp.set('lng', coords.lng);
      }
      const d = await apiRequest(`/service-centers?${sp.toString()}`);
      setDbCenters(d.centers || []);
      setSupplierPins(d.suppliers_with_location || []);
    } catch {
      setDbCenters([]);
      setSupplierPins([]);
    } finally {
      setLoading(false);
    }
  }, [gov, brand, userCoords]);

  useEffect(() => {
    loadDbCenters();
  }, [loadDbCenters]);

  useEffect(() => {
    let cancelled = false;
    if (!showOsm || sourceFilter === 'official' || sourceFilter === 'suppliers') {
      setOsmCenters([]);
      setOsmError(false);
      setOsmLoading(false);
      return;
    }

    setOsmLoading(true);
    setOsmError(false);
    fetchNearbyOsmWorkshops({
      lat: searchOrigin.lat,
      lng: searchOrigin.lng,
      radiusMeters: userCoords ? 10000 : 12000,
      governorateKey: gov || '',
      forceRefresh: refreshTick > 0,
    }).then((res) => {
      if (cancelled) return;
      setOsmCenters(res.workshops || []);
      setOsmError(Boolean(res.error));
      setOsmLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [showOsm, sourceFilter, searchOrigin.lat, searchOrigin.lng, gov, userCoords, refreshTick]);

  const visibleCenters = useMemo(() => {
    let list = [];
    if (sourceFilter === 'all') {
      list = [...dbCenters, ...supplierPins, ...(showOsm ? osmCenters : [])];
    } else if (sourceFilter === 'official') {
      list = [...dbCenters];
    } else if (sourceFilter === 'suppliers') {
      list = [...supplierPins];
    } else if (sourceFilter === 'osm') {
      list = showOsm ? [...osmCenters] : [];
    }
    if (brand && sourceFilter === 'all') {
      const bLower = brand.toLowerCase();
      const osmFiltered = osmCenters.filter(
        (c) => c.supported_brands.length === 0 || c.supported_brands.some((sb) => sb.includes(bLower))
      );
      list = [...dbCenters, ...supplierPins, ...(showOsm ? osmFiltered : [])];
    }
    return list;
  }, [dbCenters, supplierPins, osmCenters, sourceFilter, showOsm, brand]);

  const counts = useMemo(() => {
    const partners = dbCenters.filter((c) => c.source_type === 'registered_partner').length;
    const official = dbCenters.filter((c) => c.source_type === 'official_agent').length;
    return { partners, official, suppliers: supplierPins.length, osm: showOsm ? osmCenters.length : 0 };
  }, [dbCenters, supplierPins, osmCenters, showOsm]);

  const locateMe = () => {
    setGeoError('');
    setPickMode(false);
    if (!navigator.geolocation) {
      setGeoError(`${t('geoUnsupported')} ${t('geoIosHint')}`);
      return;
    }
    setLocating(true);

    const onSuccess = (pos) => {
      setLocating(false);
      const coords = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
      };
      setUserCoords(coords);
      setGeoError('');
      loadDbCenters(coords);
    };

    const onFailure = (err) => {
      setLocating(false);
      const base = err?.code === 1 ? t('geoPermissionDenied') : t('geoUnavailable');
      setGeoError(`${base} ${t('geoIosHint')}`);
    };

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err?.code === 1) {
          onFailure(err);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          onSuccess,
          onFailure,
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleMapPick = useCallback((coords) => {
    setUserCoords(coords);
    setPickMode(false);
    setGeoError('');
    loadDbCenters(coords);
  }, [loadDbCenters]);

  const renderSourceBadge = (c) => {
    if (c.source_type === 'official_agent') {
      return (
        <span className="badge badge-amber">
          <ShieldCheck size={12} /> {t('badgeOfficialAgent')}
        </span>
      );
    }
    if (c.source_type === 'verified_supplier') {
      return (
        <span className="badge" style={{ background: 'rgba(124, 58, 237, 0.14)', color: '#7c3aed' }}>
          <ShieldCheck size={12} /> {t('badgeVerifiedSupplier')}
        </span>
      );
    }
    if (c.source_type === 'osm_live') {
      return <span className="badge badge-primary">{t('badgeOsmWorkshop')}</span>;
    }
    return <span className="badge badge-green">{t('badgeRegisteredPartner')}</span>;
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>{t('centersTitle')}</h1>
          <p className="muted">{t('centersSubtitle')}</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <button type="button" id="centers-gps-btn" className="btn btn-primary btn-sm" onClick={locateMe} disabled={locating}>
            <Navigation size={15} /> {locating ? t('locatingGps') : t('useMyLocation')}
          </button>
          <button
            type="button"
            id="centers-pick-map-btn"
            className={`btn btn-sm ${pickMode ? 'btn-danger' : 'btn-outline'}`}
            onClick={() => setPickMode((p) => !p)}
          >
            <MapPin size={15} /> {pickMode ? t('pickLocationOnMapActive') : t('pickLocationOnMap')}
          </button>
          {showOsm && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setRefreshTick((n) => n + 1)}
              disabled={osmLoading}
            >
              <RefreshCw size={14} /> {t('refreshOsm')}
            </button>
          )}
        </div>
      </div>

      {userCoords && (
        <div className="alert alert-success row-between small" style={{ flexWrap: 'wrap', gap: 8 }} id="centers-location-active">
          <span>
            {t('locationActiveBanner')} · <span className="mono" dir="ltr">{userCoords.lat.toFixed(5)}, {userCoords.lng.toFixed(5)}</span>
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setUserCoords(null);
              loadDbCenters(null);
            }}
          >
            {t('clearMyLocation')}
          </button>
        </div>
      )}

      {pickMode && (
        <div className="alert alert-info small" id="centers-pick-banner">
          {t('pickLocationOnMapActive')}
        </div>
      )}

      {geoError && (
        <div className="alert alert-warn small" role="alert">
          {geoError}
        </div>
      )}

      <div className="card stack-sm">
        <div className="filters-bar" style={{ marginBottom: 0 }}>
          <div className="field">
            <label className="label" htmlFor="centers-gov">{t('governorate')}</label>
            <select
              id="centers-gov"
              className="select"
              value={gov}
              onChange={(e) => {
                setGov(e.target.value);
                setUserCoords(null);
              }}
            >
              <option value="">{t('all')}</option>
              {governorates.map((g) => (
                <option key={g.key} value={g.key}>{lang === 'ar' ? g.ar : g.en}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="centers-brand">{t('brand')}</label>
            <select id="centers-brand" className="select" value={brand} onChange={(e) => setBrand(e.target.value)}>
              <option value="">{t('all')}</option>
              {brands.map((b) => (
                <option key={b.slug} value={b.slug}>{lang === 'ar' ? b.name_ar : b.name_en}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="centers-source">{t('sourceFilterLabel')}</label>
            <select id="centers-source" className="select" value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
              <option value="all">{t('sourceAll')}</option>
              <option value="official">{t('sourceOfficialOnly')}</option>
              <option value="suppliers">{t('sourceSuppliersOnly')}</option>
              <option value="osm">{t('sourceOsmOnly')}</option>
            </select>
          </div>
        </div>

        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
          <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showOsm}
              onChange={(e) => setShowOsm(e.target.checked)}
              id="toggle-osm-workshops"
            />
            <span>{t('showOsmToggle')}</span>
          </label>
          <div className="row small" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span className="badge badge-green">● {t('legendPartner')} ({counts.partners})</span>
            <span className="badge badge-amber">● {t('legendOfficial')} ({counts.official})</span>
            <span className="badge" style={{ background: 'rgba(124, 58, 237, 0.14)', color: '#7c3aed' }}>● {t('legendSupplier')} ({counts.suppliers})</span>
            <span className="badge badge-primary">● {t('legendOsm')} ({counts.osm})</span>
          </div>
        </div>

        {osmLoading && (
          <div className="small muted">{t('osmLoadingMsg')}</div>
        )}
        {osmError && showOsm && sourceFilter !== 'official' && sourceFilter !== 'suppliers' && (
          <div className="small" style={{ color: 'var(--warn-fg, #b45309)' }}>
            {t('osmUnavailableMsg')}
          </div>
        )}
      </div>

      <ServiceCenterMap
        centers={visibleCenters}
        userCoords={userCoords}
        focusCoords={searchOrigin}
        selectedId={selected?.id}
        onSelect={setSelected}
        lang={lang}
        pickMode={pickMode}
        onMapPick={handleMapPick}
      />

      {loading && osmLoading ? (
        <div style={{ textAlign: 'center', padding: 36 }}><span className="spinner" /></div>
      ) : visibleCenters.length === 0 ? (
        <div className="empty-state stack-sm">
          <MapPin size={28} style={{ marginInline: 'auto', opacity: 0.6 }} />
          <p>{t('noVerifiedCenters')}</p>
          <div style={{ marginTop: 8 }}>
            <Link to="/register" className="btn btn-primary btn-sm">{t('navRegister')}</Link>
          </div>
        </div>
      ) : (
        <div className="grid-2">
          {visibleCenters.map((c) => {
            const name = lang === 'ar' ? (c.name_ar || c.name_en) : (c.name_en || c.name_ar);
            const address = lang === 'ar' ? (c.address_ar || c.address_en) : (c.address_en || c.address_ar);
            const hours = lang === 'ar' ? (c.working_hours_ar || c.working_hours_en) : (c.working_hours_en || c.working_hours_ar);
            const agent = lang === 'ar' ? (c.agent_name_ar || c.agent_name_en) : (c.agent_name_en || c.agent_name_ar);
            const telHref = safeTelHref(c.phone);
            const dirHref = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${c.latitude},${c.longitude}`)}`;
            const requestHref = c.source_type === 'registered_partner'
              ? `/maintenance/request?center_id=${c.id}&gov=${encodeURIComponent(c.governorate || '')}`
              : `/maintenance/request?gov=${encodeURIComponent(gov || c.governorate || '')}`;

            return (
              <div
                key={c.id}
                className="card stack-sm"
                style={{ borderColor: selected?.id === c.id ? '#dc2626' : undefined, cursor: 'pointer' }}
                onClick={() => setSelected(c)}
              >
                <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                  <div className="stack-xs">
                    <h3>{name}</h3>
                    {agent && <div className="small muted">{agent}</div>}
                  </div>
                  {c.distance_km != null && (
                    <span className="badge badge-primary">{c.distance_km} {t('distanceKm')}</span>
                  )}
                </div>

                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {renderSourceBadge(c)}
                  <span className="small muted">
                    {c.governorate}{c.city ? ` · ${c.city}` : ''}
                  </span>
                </div>

                {address && <div className="small secondary">{address}</div>}

                <div className="row small muted" style={{ flexWrap: 'wrap', gap: 10 }}>
                  {telHref && (
                    <a
                      href={telHref}
                      className="row"
                      style={{ gap: 4 }}
                      onClick={(e) => e.stopPropagation()}
                      dir="ltr"
                    >
                      <Phone size={14} /> {c.phone}
                    </a>
                  )}
                  {hours && (
                    <span className="row" style={{ gap: 4 }}>
                      <Clock size={14} /> {hours}
                    </span>
                  )}
                </div>

                {c.supported_brands?.length > 0 && (
                  <div className="row small" style={{ flexWrap: 'wrap', gap: 4 }}>
                    {c.supported_brands.map((bSlug) => (
                      <span key={bSlug} className="badge badge-slate">{bSlug.toUpperCase()}</span>
                    ))}
                  </div>
                )}

                <div className="row" style={{ marginTop: 6, flexWrap: 'wrap', gap: 8 }}>
                  <a
                    href={dirHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Navigation size={14} /> {t('getDirections')}
                  </a>
                  {c.source_type === 'registered_partner' && (
                    <Link
                      to={requestHref}
                      className="btn btn-primary btn-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Wrench size={14} /> {t('navRequest')}
                    </Link>
                  )}
                  {c.source_url && c.source_type !== 'registered_partner' && (
                    <a
                      href={c.source_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <ExternalLink size={13} /> {t('sourceLink')}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
