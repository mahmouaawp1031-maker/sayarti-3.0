/**
 * Live OpenStreetMap Overpass API fetcher for nearby car repair workshops in Egypt.
 * Runs client-side directly against public Overpass mirrors with timeout fallback
 * and a 15-minute sessionStorage cache. Never fabricates missing fields.
 */

const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const CACHE_TTL_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 8000;

function haversineKm(lat1, lon1, lat2, lon2) {
  const vals = [lat1, lon1, lat2, lon2].map(Number);
  if (vals.some((v) => !Number.isFinite(v))) return null;
  const [aLat, aLon, bLat, bLon] = vals;
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)) * 10) / 10;
}

function readCache(key) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - parsed.ts > CACHE_TTL_MS) {
      sessionStorage.removeItem(key);
      return null;
    }
    return Array.isArray(parsed.data) ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeCache(key, data) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

async function queryMirror(url, ql) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body: `data=${encodeURIComponent(ql)}`,
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function mapElementToWorkshop(el, originLat, originLng, governorateKey) {
  const tags = el?.tags || {};
  const lat = Number(el.lat ?? el.center?.lat);
  const lng = Number(el.lon ?? el.center?.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const baseName = tags.name || tags['name:ar'] || tags['name:en'] || '';
  if (!String(baseName).trim()) return null;

  const nameAr = tags['name:ar'] || baseName;
  const nameEn = tags['name:en'] || baseName;

  const street = tags['addr:street'] || tags['addr:full'] || '';
  const houseNumber = tags['addr:housenumber'] || '';
  const district = tags['addr:suburb'] || tags['addr:district'] || '';
  const city = tags['addr:city'] || '';
  const addrParts = [[houseNumber, street].filter(Boolean).join(' '), district, city].filter(Boolean);
  const address = addrParts.join(', ');

  const phone = tags.phone || tags['contact:phone'] || tags['contact:mobile'] || null;
  const hours = tags.opening_hours || null;
  const brand = tags.brand || tags['brand:en'] || tags['brand:ar'] || null;

  const services = [];
  if (tags.shop === 'tyres') services.push('tires');
  if (tags.shop === 'car_repair' || tags.amenity === 'car_repair' || tags.craft === 'car_repair') {
    services.push('car_repair');
  }

  return {
    id: `osm-${el.type}-${el.id}`,
    source_type: 'osm_live',
    name_ar: String(nameAr).trim(),
    name_en: String(nameEn).trim(),
    governorate: governorateKey || city || 'Egypt',
    city: city || district || '',
    address_ar: address || null,
    address_en: address || null,
    latitude: lat,
    longitude: lng,
    phone: phone ? String(phone).trim() : null,
    working_hours_ar: hours ? String(hours).trim() : null,
    working_hours_en: hours ? String(hours).trim() : null,
    supported_brands: brand ? [String(brand).trim().toLowerCase()] : [],
    services,
    data_source: 'OpenStreetMap',
    source_url: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    distance_km: haversineKm(originLat, originLng, lat, lng),
  };
}

export async function fetchNearbyOsmWorkshops({
  lat,
  lng,
  radiusMeters = 12000,
  governorateKey = '',
  forceRefresh = false,
}) {
  const numLat = Number(lat);
  const numLng = Number(lng);
  if (!Number.isFinite(numLat) || !Number.isFinite(numLng)) {
    return { workshops: [], error: true, source: 'osm_live' };
  }

  const cacheKey = `sayarti_osm_v1:${numLat.toFixed(2)},${numLng.toFixed(2)},${radiusMeters}`;
  if (!forceRefresh) {
    const cached = readCache(cacheKey);
    if (cached) {
      const enriched = cached
        .map((w) => ({
          ...w,
          distance_km: haversineKm(numLat, numLng, w.latitude, w.longitude),
        }))
        .sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
      return { workshops: enriched, error: false, source: 'osm_live', cached: true };
    }
  }

  const ql = `[out:json][timeout:12];(
    node["shop"="car_repair"](around:${radiusMeters},${numLat},${numLng});
    way["shop"="car_repair"](around:${radiusMeters},${numLat},${numLng});
    node["amenity"="car_repair"](around:${radiusMeters},${numLat},${numLng});
    way["amenity"="car_repair"](around:${radiusMeters},${numLat},${numLng});
    node["craft"="car_repair"](around:${radiusMeters},${numLat},${numLng});
    node["shop"="tyres"](around:${radiusMeters},${numLat},${numLng});
  );out center 40;`;

  for (const mirror of OVERPASS_MIRRORS) {
    try {
      const json = await queryMirror(mirror, ql);
      const elements = Array.isArray(json?.elements) ? json.elements : [];
      const seen = new Set();
      const workshops = [];
      for (const el of elements) {
        const mapped = mapElementToWorkshop(el, numLat, numLng, governorateKey);
        if (!mapped) continue;
        if (seen.has(mapped.id)) continue;
        seen.add(mapped.id);
        workshops.push(mapped);
      }
      workshops.sort((a, b) => (a.distance_km ?? 9999) - (b.distance_km ?? 9999));
      writeCache(cacheKey, workshops);
      return { workshops, error: false, source: 'osm_live' };
    } catch {
      // Try next public mirror
    }
  }

  return { workshops: [], error: true, source: 'osm_live' };
}
