// Forecast loading: Open-Meteo (free, no key, CC BY 4.0), localStorage cache, bundled fallbacks.
// Hourly fields used (all verified against the live API on 21 Dec 2026):
//   temperature_2m (degC), relative_humidity_2m (%), wind_speed_10m (km/h),
//   shortwave_radiation (W/m2, preceding-hour mean), wet_bulb_temperature_2m (degC)

export const HOURLY_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'wind_speed_10m',
  'shortwave_radiation',
  'wet_bulb_temperature_2m',
];

export function forecastUrl(lat, lon) {
  const p = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    hourly: HOURLY_FIELDS.join(','),
    timezone: 'auto',
    forecast_days: '2',
  });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}

/** Turn an Open-Meteo response into plain arrays. Throws if required fields are missing. */
export function normalise(json) {
  const h = json && json.hourly;
  if (!h || !Array.isArray(h.time)) throw new Error('forecast has no hourly data');
  for (const f of HOURLY_FIELDS.slice(0, 4)) {
    if (!Array.isArray(h[f]) || h[f].length !== h.time.length) throw new Error(`forecast missing ${f}`);
  }
  // Drop hours with missing core values (Open-Meteo uses null beyond the model horizon).
  const keep = h.time.map((_, i) => [0, 1, 2, 3].every((k) => Number.isFinite(h[HOURLY_FIELDS[k]][i])));
  const pick = (arr) => (Array.isArray(arr) ? arr.filter((_, i) => keep[i]) : null);
  return {
    time: pick(h.time),
    temp: pick(h.temperature_2m),
    rh: pick(h.relative_humidity_2m),
    wind: pick(h.wind_speed_10m),
    rad: pick(h.shortwave_radiation),
    wetBulb: pick(h.wet_bulb_temperature_2m),
    utcOffsetSeconds: Number(json.utc_offset_seconds) || 0,
    latitude: json.latitude,
    longitude: json.longitude,
  };
}

/** Local "YYYY-MM-DD" and hour at the forecast location for a given instant. */
export function localNow(utcOffsetSeconds, nowMs = Date.now()) {
  const d = new Date(nowMs + utcOffsetSeconds * 1000);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

/** Distinct dates present in the forecast, in order. */
export function forecastDates(fc) {
  return [...new Set(fc.time.map((t) => t.slice(0, 10)))];
}

const CACHE_KEY = 'dg.forecast.v1';

export async function fetchLive(lat, lon, fetchImpl = fetch) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 12000) : null;
  try {
    const res = await fetchImpl(forecastUrl(lat, lon), ctrl ? { signal: ctrl.signal } : undefined);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    normalise(json); // validate before caching
    return json;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Save the forecast together with the place it is for: { id, name, lat, lon }. */
export function saveCache(storage, place, json) {
  try {
    const p = { id: place.id, name: place.name, lat: place.lat, lon: place.lon };
    storage.setItem(CACHE_KEY, JSON.stringify({ place: p, savedAt: Date.now(), json }));
  } catch {
    /* storage full or disabled: ignore */
  }
}

/** True if a cached entry is for this place (same id and coordinates within ~1 km). Old entries without a place never match. */
export function cacheMatches(cached, place) {
  const p = cached && cached.place;
  if (!p || !place) return false;
  return p.id === place.id && Math.abs(p.lat - place.lat) < 0.01 && Math.abs(p.lon - place.lon) < 0.01;
}

export function loadCache(storage) {
  try {
    const raw = storage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function loadBundled(name) {
  const res = await fetch(new URL(`../data/${name}`, import.meta.url));
  if (!res.ok) throw new Error(`could not load ${name}`);
  return res.json();
}
