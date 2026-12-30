import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Sparkles, MapPin, Wrench, PackageSearch, CarFront, ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../api/client';

export default function HomePage() {
  const { lang, t, dashboardPath } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [brands, setBrands] = useState([]);
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    apiRequest('/vehicles/brands').then((d) => setBrands(d.brands || [])).catch(() => {});
    apiRequest('/admin/public-summary').then((d) => setSummary(d)).catch(() => {});
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return navigate('/parts');
    navigate(`/parts?q=${encodeURIComponent(q)}`);
  };

  const Arrow = lang === 'ar' ? ArrowLeft : ArrowRight;

  const coreServices = [
    { id: 'svc-diagnosis', to: '/diagnosis', icon: Sparkles, title: t('svc1Title'), desc: t('svc1Desc') },
    { id: 'svc-centers', to: '/service-centers', icon: MapPin, title: t('svc2Title'), desc: t('svc2Desc') },
    { id: 'svc-request', to: '/maintenance/request', icon: Wrench, title: t('svc3Title'), desc: t('svc3Desc') },
    { id: 'svc-parts', to: '/parts', icon: PackageSearch, title: t('svc4Title'), desc: t('svc4Desc') },
    { id: 'svc-mycar', to: dashboardPath, icon: CarFront, title: t('svc5Title'), desc: t('svc5Desc') },
  ];

  return (
    <div className="stack-lg">
      <section className="hero-panel">
        <div style={{ maxWidth: 740 }}>
          <h1>{t('heroTitle')}</h1>
          <p className="secondary" style={{ marginTop: 10, fontSize: '1.02rem' }}>{t('heroSubtitle')}</p>
          <form className="search-bar" onSubmit={handleSearch}>
            <input
              id="home-search-input"
              type="search"
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('heroSearchPlaceholder')}
            />
            <button type="submit" className="btn btn-primary" id="home-search-btn">
              <Search size={17} />
              <span>{t('searchBtn')}</span>
            </button>
          </form>
        </div>
      </section>

      <section className="section-block" style={{ marginTop: 0 }}>
        <h2 style={{ marginBottom: 14 }}>{t('servicesHeading')}</h2>
        <div className="services-grid">
          {coreServices.map((s) => {
            const Icon = s.icon;
            return (
              <Link key={s.id} id={s.id} to={s.to} className="service-card">
                <span className="service-icon"><Icon size={22} /></span>
                <h3>{s.title}</h3>
                <p className="small muted" style={{ flex: 1 }}>{s.desc}</p>
                <span className="small" style={{ color: 'var(--primary)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('viewDetails')} <Arrow size={14} />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {summary && (
        <section className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div className="row">
              <ShieldCheck size={20} style={{ color: 'var(--primary)' }} />
              <h3>{t('dataHonestyTitle')}</h3>
            </div>
            <span className="small muted">{t('dataHonestyNote')}</span>
          </div>
          <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))' }}>
            <div className="stat-card"><div className="stat-value">{summary.brands}</div><div className="stat-label">{t('statBrands')}</div></div>
            <div className="stat-card"><div className="stat-value">{summary.models}</div><div className="stat-label">{t('statModels')}</div></div>
            <div className="stat-card"><div className="stat-value">{summary.trims}</div><div className="stat-label">{t('statTrims')}</div></div>
            <div className="stat-card"><div className="stat-value">{summary.spare_parts}</div><div className="stat-label">{t('statParts')}</div></div>
            <div className="stat-card"><div className="stat-value">{summary.active_priced_offers}</div><div className="stat-label">{t('statOffers')}</div></div>
            <div className="stat-card"><div className="stat-value">{summary.verified_service_centers}</div><div className="stat-label">{t('statCenters')}</div></div>
          </div>
        </section>
      )}

      <section>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2>{t('brandsHeading')}</h2>
          <Link to="/vehicles" className="btn btn-outline btn-sm">{t('navVehicles')}</Link>
        </div>
        <div className="brands-grid">
          {brands.map((b) => (
            <Link key={b.id} to={`/vehicles?brand_id=${b.id}`} className="brand-tile">
              <strong style={{ fontSize: '0.95rem' }}>{lang === 'ar' ? b.name_ar : b.name_en}</strong>
              <span className="small muted" style={{ marginTop: 3 }}>
                {b.trims_count} {t('brandsCountSuffix')}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
