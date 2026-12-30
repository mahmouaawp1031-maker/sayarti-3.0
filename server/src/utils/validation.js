// ISO 3779 10th-character model year lookup (1995-2030 range relevant to Egypt fleet)
const VIN_YEAR_MAP = {
  S: 1995, T: 1996, V: 1997, W: 1998, X: 1999,
  Y: 2000, '1': 2001, '2': 2002, '3': 2003, '4': 2004,
  '5': 2005, '6': 2006, '7': 2007, '8': 2008, '9': 2009,
  A: 2010, B: 2011, C: 2012, D: 2013, E: 2014,
  F: 2015, G: 2016, H: 2017, J: 2018, K: 2019,
  L: 2020, M: 2021, N: 2022, P: 2023, R: 2024,
  S2: 2025, // handled explicitly below
};

function decodeVinYear(char) {
  const c = String(char || '').toUpperCase();
  const modern = {
    L: 2020, M: 2021, N: 2022, P: 2023, R: 2024, S: 2025, T: 2026, V: 2027,
    W: 2028, X: 2029, Y: 2030, A: 2010, B: 2011, C: 2012, D: 2013, E: 2014,
    F: 2015, G: 2016, H: 2017, J: 2018, K: 2019,
  };
  if (modern[c]) return [modern[c], ...(VIN_YEAR_MAP[c] && VIN_YEAR_MAP[c] !== modern[c] ? [VIN_YEAR_MAP[c]] : [])];
  if (VIN_YEAR_MAP[c]) return [VIN_YEAR_MAP[c]];
  return [];
}

function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => v == null || Number.isNaN(Number(v)))) return null;
  const R = 6371;
  const dLat = ((Number(lat2) - Number(lat1)) * Math.PI) / 180;
  const dLon = ((Number(lon2) - Number(lon1)) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((Number(lat1) * Math.PI) / 180) *
      Math.cos((Number(lat2) * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function toNullableNumber(val) {
  if (val === '' || val === null || val === undefined) return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function toNullableInt(val) {
  const n = toNullableNumber(val);
  return n === null ? null : Math.round(n);
}

function safeJsonParse(raw, fallback = null) {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch { return fallback; }
}

const EGYPT_GOVERNORATES = [
  { key: 'Cairo', en: 'Cairo', ar: 'القاهرة', lat: 30.0444, lng: 31.2357 },
  { key: 'Giza', en: 'Giza', ar: 'الجيزة', lat: 30.0131, lng: 31.2089 },
  { key: 'Alexandria', en: 'Alexandria', ar: 'الإسكندرية', lat: 31.2001, lng: 29.9187 },
  { key: 'Qalyubia', en: 'Qalyubia', ar: 'القليوبية', lat: 30.1792, lng: 31.2056 },
  { key: 'Dakahlia', en: 'Dakahlia', ar: 'الدقهلية', lat: 31.0409, lng: 31.3785 },
  { key: 'Sharqia', en: 'Sharqia', ar: 'الشرقية', lat: 30.5877, lng: 31.5020 },
  { key: 'Gharbia', en: 'Gharbia', ar: 'الغربية', lat: 30.7865, lng: 31.0004 },
  { key: 'Monufia', en: 'Monufia', ar: 'المنوفية', lat: 30.5594, lng: 31.0118 },
  { key: 'Beheira', en: 'Beheira', ar: 'البحيرة', lat: 31.0364, lng: 30.4682 },
  { key: 'Ismailia', en: 'Ismailia', ar: 'الإسماعيلية', lat: 30.5965, lng: 32.2715 },
  { key: 'Suez', en: 'Suez', ar: 'السويس', lat: 29.9668, lng: 32.5498 },
  { key: 'Port Said', en: 'Port Said', ar: 'بورسعيد', lat: 31.2653, lng: 32.3019 },
  { key: 'Red Sea', en: 'Red Sea', ar: 'البحر الأحمر', lat: 27.2579, lng: 33.8116 },
  { key: 'Assiut', en: 'Assiut', ar: 'أسيوط', lat: 27.1809, lng: 31.1837 },
  { key: 'Luxor', en: 'Luxor', ar: 'الأقصر', lat: 25.6872, lng: 32.6396 },
  { key: 'Aswan', en: 'Aswan', ar: 'أسوان', lat: 24.0889, lng: 32.8998 },
  { key: 'Minya', en: 'Minya', ar: 'المنيا', lat: 28.1099, lng: 30.7503 },
  { key: 'Fayoum', en: 'Fayoum', ar: 'الفيوم', lat: 29.3084, lng: 30.8428 },
  { key: 'Sohag', en: 'Sohag', ar: 'سوهاج', lat: 26.5569, lng: 31.6948 },
  { key: 'Mansoura', en: 'Damietta', ar: 'دمياط', lat: 31.4175, lng: 31.8144 },
];

module.exports = { decodeVinYear, haversineKm, toNullableNumber, toNullableInt, safeJsonParse, EGYPT_GOVERNORATES };
