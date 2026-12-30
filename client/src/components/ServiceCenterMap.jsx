import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pinColor(sourceType, active) {
  if (active) return '#dc2626';
  if (sourceType === 'official_agent') return '#d97706';
  if (sourceType === 'verified_supplier') return '#7c3aed';
  if (sourceType === 'osm_live') return '#2563eb';
  return '#0b5d6b';
}

function createPinIcon(sourceType, active) {
  const color = pinColor(sourceType, active);
  return L.divIcon({
    className: 'sayarti-map-pin',
    html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:${color};transform:rotate(-45deg);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#fff;transform:rotate(45deg);"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 28],
    popupAnchor: [0, -28],
  });
}

function safeTelHref(phone) {
  const cleaned = String(phone || '').replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
}

export default function ServiceCenterMap({
  centers,
  userCoords,
  focusCoords,
  selectedId,
  onSelect,
  lang,
  pickMode = false,
  onMapPick,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const onMapPickRef = useRef(onMapPick);
  const pickModeRef = useRef(pickMode);

  useEffect(() => { onMapPickRef.current = onMapPick; }, [onMapPick]);
  useEffect(() => { pickModeRef.current = pickMode; }, [pickMode]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapRef.current = L.map(containerRef.current).setView([30.0444, 31.2357], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(mapRef.current);

    mapRef.current.on('click', (e) => {
      if (pickModeRef.current && onMapPickRef.current) {
        onMapPickRef.current({
          lat: Number(e.latlng.lat.toFixed(6)),
          lng: Number(e.latlng.lng.toFixed(6)),
        });
      }
    });

    const resizeTimer = setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 150);
    const onResize = () => mapRef.current?.invalidateSize();
    window.addEventListener('resize', onResize);

    return () => {
      clearTimeout(resizeTimer);
      window.removeEventListener('resize', onResize);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = [];
    if (userCoords && Number.isFinite(Number(userCoords.lat)) && Number.isFinite(Number(userCoords.lng))) {
      const userMarker = L.circleMarker([Number(userCoords.lat), Number(userCoords.lng)], {
        radius: 9,
        color: '#0284c7',
        fillColor: '#38bdf8',
        fillOpacity: 0.9,
      })
        .addTo(map)
        .bindPopup(escapeHtml(lang === 'ar' ? 'موقعك الحالي' : 'Your location'));
      markersRef.current.push(userMarker);
      bounds.push([Number(userCoords.lat), Number(userCoords.lng)]);
    }

    centers.forEach((c) => {
      const lat = Number(c.latitude);
      const lng = Number(c.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const name = lang === 'ar' ? (c.name_ar || c.name_en) : (c.name_en || c.name_ar);
      const sourceLabel = c.source_type === 'official_agent'
        ? (lang === 'ar' ? 'توكيل رسمي موثق' : 'Verified Official Agent')
        : c.source_type === 'verified_supplier'
          ? (lang === 'ar' ? 'مورد قطع غيار موثق' : 'Verified Parts Supplier')
          : c.source_type === 'osm_live'
            ? (lang === 'ar' ? 'ورشة من خرائط OSM' : 'OpenStreetMap Workshop')
            : (lang === 'ar' ? 'مركز شريك موثق' : 'Verified Partner Center');

      const phone = c.phone ? String(c.phone).trim() : '';
      const telHref = safeTelHref(phone);
      const dirHref = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lng}`)}`;
      const dirText = lang === 'ar' ? 'الاتجاهات' : 'Directions';
      const addr = lang === 'ar' ? (c.address_ar || c.address_en) : (c.address_en || c.address_ar);

      const parts = [
        `<div style="min-width:170px;line-height:1.45;">`,
        `<strong>${escapeHtml(name)}</strong>`,
        `<div style="font-size:11px;opacity:0.8;margin-top:2px;">${escapeHtml(sourceLabel)}</div>`,
        addr ? `<div style="font-size:12px;margin-top:4px;">${escapeHtml(addr)}</div>` : '',
        telHref ? `<div style="margin-top:4px;"><a href="${escapeHtml(telHref)}" dir="ltr">${escapeHtml(phone)}</a></div>` : '',
        `<div style="margin-top:6px;"><a href="${escapeHtml(dirHref)}" target="_blank" rel="noopener noreferrer" style="font-weight:600;color:#0b5d6b;">${escapeHtml(dirText)} ↗</a></div>`,
        `</div>`,
      ];

      const marker = L.marker([lat, lng], {
        icon: createPinIcon(c.source_type, c.id === selectedId),
      })
        .addTo(map)
        .bindPopup(parts.join(''))
        .on('click', () => {
          if (!pickModeRef.current) onSelect?.(c);
        });

      markersRef.current.push(marker);
      bounds.push([lat, lng]);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    } else if (focusCoords && Number.isFinite(Number(focusCoords.lat)) && Number.isFinite(Number(focusCoords.lng))) {
      map.setView([Number(focusCoords.lat), Number(focusCoords.lng)], 11);
    } else {
      map.setView([30.0444, 31.2357], 6);
    }
  }, [centers, userCoords, focusCoords, selectedId, lang, onSelect]);

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '400px',
        border: pickMode ? '2px solid #7c3aed' : '1px solid var(--border)',
        borderRadius: 'var(--radius-md)',
        cursor: pickMode ? 'crosshair' : undefined,
        zIndex: 0,
      }}
      id="service-center-map"
    />
  );
}
