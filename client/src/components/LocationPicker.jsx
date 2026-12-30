import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Navigation, MapPin, ExternalLink, Trash2 } from 'lucide-react';

const DEFAULT_CAIRO = [30.0444, 31.2357];

function isValidCoord(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  return (
    lat !== '' &&
    lng !== '' &&
    lat !== null &&
    lng !== null &&
    lat !== undefined &&
    lng !== undefined &&
    Number.isFinite(la) &&
    Number.isFinite(ln) &&
    la >= -90 &&
    la <= 90 &&
    ln >= -180 &&
    ln <= 180
  );
}

function parseCoordsInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;

  // Match Google Maps @lat,lng
  let m = text.match(/@(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (m && isValidCoord(m[1], m[2])) {
    return { latitude: Number(Number(m[1]).toFixed(6)), longitude: Number(Number(m[2]).toFixed(6)) };
  }

  // Match ?q=lat,lng or query=lat,lng or ll=lat,lng or destination=lat,lng
  m = text.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i);
  if (m && isValidCoord(m[1], m[2])) {
    return { latitude: Number(Number(m[1]).toFixed(6)), longitude: Number(Number(m[2]).toFixed(6)) };
  }

  // Match plain "30.0566, 31.3452"
  m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,،\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (m && isValidCoord(m[1], m[2])) {
    return { latitude: Number(Number(m[1]).toFixed(6)), longitude: Number(Number(m[2]).toFixed(6)) };
  }

  return null;
}

function createSelectedPin() {
  return L.divIcon({
    className: 'sayarti-picker-pin',
    html: '<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#7c3aed;transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#fff;transform:rotate(45deg);"></div></div>',
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  });
}

export default function LocationPicker({
  latitude,
  longitude,
  onChange,
  lang,
  t,
  height = 240,
  compact = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);

  const [locating, setLocating] = useState(false);
  const [geoErr, setGeoErr] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkErr, setLinkErr] = useState('');

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const hasCoords = isValidCoord(latitude, longitude);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const initialCenter = isValidCoord(latitude, longitude)
      ? [Number(latitude), Number(longitude)]
      : DEFAULT_CAIRO;
    const initialZoom = isValidCoord(latitude, longitude) ? 14 : 6;

    const map = L.map(containerRef.current).setView(initialCenter, initialZoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (e) => {
      const nextLat = Number(e.latlng.lat.toFixed(6));
      const nextLng = Number(e.latlng.lng.toFixed(6));
      setGeoErr('');
      setLinkErr('');
      onChangeRef.current?.({ latitude: nextLat, longitude: nextLng });
    });

    mapRef.current = map;

    const resizeTimer = setTimeout(() => map.invalidateSize(), 150);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);

    return () => {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize map once; coord updates handled in next effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }

    if (isValidCoord(latitude, longitude)) {
      const latNum = Number(latitude);
      const lngNum = Number(longitude);
      markerRef.current = L.marker([latNum, lngNum], { icon: createSelectedPin() }).addTo(map);
      map.setView([latNum, lngNum], Math.max(map.getZoom(), 14));
    }
  }, [latitude, longitude]);

  const handleUseGps = () => {
    setGeoErr('');
    setLinkErr('');
    if (!navigator.geolocation) {
      setGeoErr(t('geoUnsupported'));
      return;
    }
    setLocating(true);

    const onSuccess = (pos) => {
      setLocating(false);
      setGeoErr('');
      const nextLat = Number(pos.coords.latitude.toFixed(6));
      const nextLng = Number(pos.coords.longitude.toFixed(6));
      onChange?.({ latitude: nextLat, longitude: nextLng });
    };

    const onFailure = (err) => {
      setLocating(false);
      if (err?.code === 1) {
        setGeoErr(`${t('geoPermissionDenied')} ${t('geoIosHint')}`);
      } else {
        setGeoErr(`${t('geoUnavailable')} ${t('geoIosHint')}`);
      }
    };

    navigator.geolocation.getCurrentPosition(
      onSuccess,
      (err) => {
        if (err?.code === 1) {
          onFailure(err);
          return;
        }
        // One fallback with lower accuracy for faster mobile lock
        navigator.geolocation.getCurrentPosition(
          onSuccess,
          onFailure,
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleApplyLink = () => {
    setLinkErr('');
    const parsed = parseCoordsInput(linkText);
    if (!parsed) {
      setLinkErr(t('invalidLocationLink'));
      return;
    }
    setGeoErr('');
    onChange?.(parsed);
    setLinkText('');
  };

  const mapsHref = hasCoords
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${Number(latitude)},${Number(longitude)}`)}`
    : '';

  return (
    <div
      className="stack-sm"
      style={{
        padding: compact ? 10 : 14,
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--surface-elevated)',
      }}
    >
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 6 }}>
          <MapPin size={16} style={{ color: 'var(--primary)' }} />
          <strong className="small">{t('shopLocationTitle')}</strong>
        </div>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            id="location-picker-gps-btn"
            className="btn btn-primary btn-sm"
            onClick={handleUseGps}
            disabled={locating}
          >
            <Navigation size={14} /> {locating ? t('locatingGps') : t('useCurrentGpsBtn')}
          </button>
          {hasCoords && (
            <>
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline btn-sm"
              >
                <ExternalLink size={13} /> {t('openInGoogleMaps')}
              </a>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onChange?.({ latitude: '', longitude: '' })}
              >
                <Trash2 size={13} /> {t('clearLocation')}
              </button>
            </>
          )}
        </div>
      </div>

      <p className="small muted" style={{ margin: 0 }}>{t('tapMapToPinHint')}</p>

      {geoErr && <div className="alert alert-warn small" role="alert">{geoErr}</div>}

      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: `${height}px`,
          borderRadius: 'var(--radius-sm, 8px)',
          border: '1px solid var(--border)',
          cursor: 'crosshair',
          zIndex: 0,
        }}
        aria-label={t('shopLocationTitle')}
      />

      <div className="row" style={{ flexWrap: 'nowrap', gap: 6 }}>
        <input
          type="text"
          className="input"
          placeholder={t('pasteMapsLinkPlaceholder')}
          value={linkText}
          onChange={(e) => setLinkText(e.target.value)}
          dir="ltr"
        />
        <button type="button" className="btn btn-outline btn-sm" onClick={handleApplyLink} style={{ whiteSpace: 'nowrap' }}>
          {t('applyLocationLink')}
        </button>
      </div>
      {linkErr && <div className="small" style={{ color: 'var(--danger, #dc2626)' }}>{linkErr}</div>}

      <div className="grid-2 small">
        <div className="field">
          <label className="label">Latitude</label>
          <input
            type="number"
            step="any"
            className="input mono"
            dir="ltr"
            value={latitude ?? ''}
            onChange={(e) => onChange?.({ latitude: e.target.value, longitude: longitude ?? '' })}
            placeholder="30.044400"
          />
        </div>
        <div className="field">
          <label className="label">Longitude</label>
          <input
            type="number"
            step="any"
            className="input mono"
            dir="ltr"
            value={longitude ?? ''}
            onChange={(e) => onChange?.({ latitude: latitude ?? '', longitude: e.target.value })}
            placeholder="31.235700"
          />
        </div>
      </div>

      {hasCoords && (
        <div className="small" style={{ color: 'var(--green, #16a34a)', fontWeight: 600 }}>
          {t('locationSavedCoords')}: <span className="mono" dir="ltr">{Number(latitude).toFixed(6)}, {Number(longitude).toFixed(6)}</span>
        </div>
      )}
    </div>
  );
}
