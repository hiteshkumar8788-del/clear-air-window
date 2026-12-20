import type {
  AirQualityResponseData,
  AlertCondition,
  AlertEvaluationItem,
  AlertPollutant,
  AlertRule,
  ApiMeta,
  AssistantResponse,
  CityComparisonItem,
  ForecastResponseData,
  HistoricalTrendsData,
  HourlyForecastPoint,
  LocationPoint,
  RecommendationsResponseData,
  StatisticalTrendInsight,
  TimeWindowRecommendation,
  TwoPinComparisonSnapshot,
  UsAqiCategory,
  UserPreferences,
} from '../types/api';
import type { IndiaHierarchyResponse } from '../types/hierarchy';

const PREFS_KEY = 'clear_air_window_prefs_static_v1';
const ALERTS_KEY = 'clear_air_window_alerts_static_v1';

const FALLBACK_CITIES: LocationPoint[] = [
  { name: 'Kolkata', admin1: 'West Bengal', country: 'India', lat: 22.5726, lon: 88.3639, timezone: 'Asia/Kolkata' },
  { name: 'New Delhi', admin1: 'Delhi', country: 'India', lat: 28.6139, lon: 77.209, timezone: 'Asia/Kolkata' },
  { name: 'Mumbai', admin1: 'Maharashtra', country: 'India', lat: 19.076, lon: 72.8777, timezone: 'Asia/Kolkata' },
  { name: 'Bengaluru', admin1: 'Karnataka', country: 'India', lat: 12.9716, lon: 77.5946, timezone: 'Asia/Kolkata' },
  { name: 'Chennai', admin1: 'Tamil Nadu', country: 'India', lat: 13.0827, lon: 80.2707, timezone: 'Asia/Kolkata' },
  { name: 'Hyderabad', admin1: 'Telangana', country: 'India', lat: 17.385, lon: 78.4867, timezone: 'Asia/Kolkata' },
  { name: 'Mirzapur', admin1: 'Uttar Pradesh', country: 'India', lat: 25.1449, lon: 82.5653, timezone: 'Asia/Kolkata' },
  { name: 'Gorakhpur', admin1: 'Uttar Pradesh', country: 'India', lat: 26.7606, lon: 83.3732, timezone: 'Asia/Kolkata' },
  { name: 'Bargadwa', admin1: 'Gorakhpur, Uttar Pradesh', country: 'India', lat: 26.8041, lon: 83.3526, timezone: 'Asia/Kolkata' },
  { name: 'Lucknow', admin1: 'Uttar Pradesh', country: 'India', lat: 26.8467, lon: 80.9462, timezone: 'Asia/Kolkata' },
  { name: 'Varanasi', admin1: 'Uttar Pradesh', country: 'India', lat: 25.3176, lon: 82.9739, timezone: 'Asia/Kolkata' },
  { name: 'Prayagraj', admin1: 'Uttar Pradesh', country: 'India', lat: 25.4358, lon: 81.8463, timezone: 'Asia/Kolkata' },
  { name: 'Kanpur', admin1: 'Uttar Pradesh', country: 'India', lat: 26.4499, lon: 80.3319, timezone: 'Asia/Kolkata' },
  { name: 'Patna', admin1: 'Bihar', country: 'India', lat: 25.5941, lon: 85.1376, timezone: 'Asia/Kolkata' },
  { name: 'Jaipur', admin1: 'Rajasthan', country: 'India', lat: 26.9124, lon: 75.7873, timezone: 'Asia/Kolkata' },
  { name: 'Pune', admin1: 'Maharashtra', country: 'India', lat: 18.5204, lon: 73.8567, timezone: 'Asia/Kolkata' },
  { name: 'Ahmedabad', admin1: 'Gujarat', country: 'India', lat: 23.0225, lon: 72.5714, timezone: 'Asia/Kolkata' },
  { name: 'Bhopal', admin1: 'Madhya Pradesh', country: 'India', lat: 23.2599, lon: 77.4126, timezone: 'Asia/Kolkata' },
  { name: 'Indore', admin1: 'Madhya Pradesh', country: 'India', lat: 22.7196, lon: 75.8577, timezone: 'Asia/Kolkata' },
];

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function categorizeUsAqi(usAqi: number | null): UsAqiCategory {
  if (usAqi === null) {
    return {
      label: 'Unavailable',
      range: 'N/A',
      level: 'unknown',
      guidance: 'US AQI value is currently unavailable.',
    };
  }
  if (usAqi <= 50) return { label: 'Good', range: '0–50', level: 'good', guidance: 'Modelled air quality is satisfactory under the US AQI scale.' };
  if (usAqi <= 100) return { label: 'Moderate', range: '51–100', level: 'moderate', guidance: 'Acceptable overall; unusually sensitive individuals should monitor symptoms.' };
  if (usAqi <= 150) return { label: 'Unhealthy for Sensitive Groups', range: '101–150', level: 'sensitive', guidance: 'Sensitive groups should prefer lower-pollution time windows.' };
  if (usAqi <= 200) return { label: 'Unhealthy', range: '151–200', level: 'unhealthy', guidance: 'Consider reducing prolonged outdoor exertion; check comparatively cleaner windows.' };
  if (usAqi <= 300) return { label: 'Very Unhealthy', range: '201–300', level: 'very_unhealthy', guidance: 'Elevated pollution forecast; limit outdoor activities where possible.' };
  return { label: 'Hazardous', range: '301+', level: 'hazardous', guidance: 'Severe pollution levels forecast; avoid strenuous outdoor activity.' };
}

async function fetchDirectOpenMeteo(lat: number, lon: number) {
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi&hourly=pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,us_aqi,european_aqi&timezone=auto&forecast_days=3`;
  const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,wind_speed_10m,precipitation,uv_index&timezone=auto&forecast_days=3`;

  const [aqRes, wRes] = await Promise.all([fetch(aqUrl), fetch(wUrl).catch(() => null)]);
  if (!aqRes.ok) throw new Error(`Open-Meteo returned HTTP ${aqRes.status}`);
  const aq = await aqRes.json();
  const w = wRes && wRes.ok ? await wRes.json() : null;

  const wMap = new Map<string, { t: number | null; ws: number | null; p: number | null; uv: number | null }>();
  if (w?.hourly?.time) {
    for (let i = 0; i < w.hourly.time.length; i++) {
      wMap.set(w.hourly.time[i], {
        t: num(w.hourly.temperature_2m?.[i]),
        ws: num(w.hourly.wind_speed_10m?.[i]),
        p: num(w.hourly.precipitation?.[i]),
        uv: num(w.hourly.uv_index?.[i]),
      });
    }
  }

  const hourly: HourlyForecastPoint[] = (aq.hourly?.time || []).map((time: string, i: number) => {
    const wh = wMap.get(time);
    return {
      time,
      pm2_5: num(aq.hourly?.pm2_5?.[i]),
      pm10: num(aq.hourly?.pm10?.[i]),
      carbon_monoxide: num(aq.hourly?.carbon_monoxide?.[i]),
      nitrogen_dioxide: num(aq.hourly?.nitrogen_dioxide?.[i]),
      sulphur_dioxide: num(aq.hourly?.sulphur_dioxide?.[i]),
      ozone: num(aq.hourly?.ozone?.[i]),
      us_aqi: num(aq.hourly?.us_aqi?.[i]),
      european_aqi: num(aq.hourly?.european_aqi?.[i]),
      temperature_2m: wh?.t ?? null,
      wind_speed_10m: wh?.ws ?? null,
      precipitation: wh?.p ?? null,
    };
  });

  const usAqi = num(aq.current?.us_aqi);
  return {
    latitude: aq.latitude ?? lat,
    longitude: aq.longitude ?? lon,
    timezone: aq.timezone || 'Asia/Kolkata',
    utc_offset_seconds: aq.utc_offset_seconds ?? 19800,
    current: {
      pm2_5: num(aq.current?.pm2_5),
      pm10: num(aq.current?.pm10),
      carbon_monoxide: num(aq.current?.carbon_monoxide),
      nitrogen_dioxide: num(aq.current?.nitrogen_dioxide),
      sulphur_dioxide: num(aq.current?.sulphur_dioxide),
      ozone: num(aq.current?.ozone),
      us_aqi: usAqi,
      european_aqi: num(aq.current?.european_aqi),
      us_aqi_category: categorizeUsAqi(usAqi),
      measured_at: aq.current?.time || new Date().toISOString(),
    },
    weather: {
      temperature_2m: num(w?.current?.temperature_2m),
      relative_humidity_2m: num(w?.current?.relative_humidity_2m),
      precipitation: num(w?.current?.precipitation),
      wind_speed_10m: num(w?.current?.wind_speed_10m),
      wind_direction_10m: num(w?.current?.wind_direction_10m),
      uv_index: wMap.get(((w?.current?.time || aq.current?.time || '') as string).slice(0, 13) + ':00')?.uv ?? null,
      time: w?.current?.time || new Date().toISOString(),
    },
    hourly,
  };
}

function getLocalHourIso(utcOffsetSeconds: number): string {
  const d = new Date(Date.now() + utcOffsetSeconds * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:00`;
}

function addHourIso(iso: string, hrs: number): string {
  const [dp, tp = '00:00'] = iso.split('T');
  const [y, m, d] = dp.split('-').map(Number);
  const [hh, mm] = tp.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh + hrs, mm));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}T${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())}`;
}

function staticMeta(dataType: ApiMeta['data_type'] = 'model_forecast'): ApiMeta {
  return {
    source: 'Open-Meteo (Static GitHub Pages Mode)',
    data_type: dataType,
    aqi_methodology: 'US EPA AQI (Open-Meteo Model)',
    fetched_at: new Date().toISOString(),
    cache_hit: false,
    stale: false,
  };
}

export async function fallbackAirQuality(lat: number, lon: number, name: string): Promise<{ data: AirQualityResponseData; meta: ApiMeta }> {
  const b = await fetchDirectOpenMeteo(lat, lon);
  return {
    data: {
      location: { name, lat: b.latitude, lon: b.longitude, timezone: b.timezone },
      current: b.current,
      weather: b.weather,
      cpcb_stations: [],
    },
    meta: staticMeta(),
  };
}

export async function fallbackForecast(lat: number, lon: number, name: string, hours: number): Promise<{ data: ForecastResponseData; meta: ApiMeta }> {
  const b = await fetchDirectOpenMeteo(lat, lon);
  const anchor = getLocalHourIso(b.utc_offset_seconds);
  const upcoming = b.hourly.filter((p) => p.time >= anchor).slice(0, hours);
  const valid = upcoming.filter((p): p is HourlyForecastPoint & { pm2_5: number } => p.pm2_5 !== null);
  let trend: ForecastResponseData['trend'] = 'Unknown';
  let trendAnalysis: StatisticalTrendInsight | undefined;
  if (valid.length >= 4) {
    const half = Math.floor(valid.length / 2);
    const first = valid.slice(0, half).reduce((s, p) => s + p.pm2_5, 0) / half;
    const second = valid.slice(half).reduce((s, p) => s + p.pm2_5, 0) / (valid.length - half);
    const delta = second - first;
    trend = delta > 3 ? 'Rising' : delta < -3 ? 'Falling' : 'Stable';
    const peak = valid.reduce((a, c) => (c.pm2_5 > a.pm2_5 ? c : a));
    const low = valid.reduce((a, c) => (c.pm2_5 < a.pm2_5 ? c : a));
    trendAnalysis = {
      direction: trend,
      change_percent: first > 0 ? Math.round(((second - first) / first) * 100) : 0,
      peak_hour: peak.time,
      peak_pm25: round1(peak.pm2_5),
      lowest_hour: low.time,
      lowest_pm25: round1(low.pm2_5),
      spike_hours: [],
      summary: `PM2.5 is ${trend.toLowerCase()} across the upcoming ${upcoming.length}h window.`,
    };
  }
  return {
    data: {
      location: { name, lat: b.latitude, lon: b.longitude, timezone: b.timezone },
      hours: upcoming.length,
      trend,
      trend_analysis: trendAnalysis,
      hourly: upcoming,
    },
    meta: staticMeta(),
  };
}

export async function fallbackRecommendations(lat: number, lon: number, name: string, duration: 1 | 2 | 3): Promise<{ data: RecommendationsResponseData; meta: ApiMeta }> {
  const b = await fetchDirectOpenMeteo(lat, lon);
  const anchor = getLocalHourIso(b.utc_offset_seconds);
  const upcoming = b.hourly.filter((p) => p.time >= anchor).slice(0, 24);
  const validPm = upcoming.map((p) => p.pm2_5).filter((v): v is number => v !== null);
  const baseline = validPm.length ? round1(validPm.reduce((s, n) => s + n, 0) / validPm.length) : null;

  const cands: Array<{ idx: number; rec: TimeWindowRecommendation }> = [];
  for (let i = 0; i <= upcoming.length - duration; i++) {
    const slice = upcoming.slice(i, i + duration);
    if (!slice.every((p) => p.pm2_5 !== null)) continue;
    const avg25 = round1(slice.reduce((s, p) => s + (p.pm2_5 as number), 0) / duration);
    const pm10s = slice.map((p) => p.pm10).filter((v): v is number => v !== null);
    const avg10 = pm10s.length ? round1(pm10s.reduce((s, n) => s + n, 0) / pm10s.length) : null;
    const winds = slice.map((p) => p.wind_speed_10m).filter((v): v is number => v !== null);
    const windAvg = winds.length ? round1(winds.reduce((s, n) => s + n, 0) / winds.length) : null;
    const pct = baseline && baseline > 0 ? Math.round(((baseline - avg25) / baseline) * 100) : 0;
    cands.push({
      idx: i,
      rec: {
        rank: 1,
        start: slice[0].time,
        end: addHourIso(slice[slice.length - 1].time, 1),
        duration_hours: duration,
        average_pm25: avg25,
        average_pm10: avg10,
        average_us_aqi: null,
        percent_better_than_avg: pct,
        wind_speed_avg: windAvg,
        precipitation_max: null,
        reason: `Predicted average PM2.5 of ${avg25} µg/m³${pct > 0 && baseline ? ` — ${pct}% lower than the 24h average (${baseline} µg/m³)` : ''}.`,
        confidence: avg10 !== null ? 'High' : 'Medium',
      },
    });
  }
  cands.sort((a, b) => a.rec.average_pm25 - b.rec.average_pm25);
  const picked: typeof cands = [];
  for (const c of cands) {
    if (picked.length >= 3) break;
    if (picked.every((p) => Math.abs(p.idx - c.idx) >= duration)) picked.push(c);
  }
  for (const c of cands) {
    if (picked.length >= 3) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return {
    data: {
      location: name,
      duration_hours: duration,
      evaluated_hours: upcoming.length,
      baseline_24h_avg_pm25: baseline,
      recommendations: picked.map((p, i) => ({ ...p.rec, rank: i + 1 })),
      disclaimer: 'Comparatively better forecast window based on Open-Meteo model data — not a guarantee that outdoor air is medically safe.',
      limitations: ['Hourly forecasts are model estimates and may differ from street-level readings.'],
    },
    meta: staticMeta(),
  };
}

export async function fallbackHistory(lat: number, lon: number, name: string, days: number): Promise<{ data: HistoricalTrendsData; meta: ApiMeta }> {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=pm2_5,pm10,us_aqi&past_days=${days}&forecast_days=1&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`History API failed (${res.status})`);
  const raw = await res.json();
  const byDate = new Map<string, number[]>();
  const byDate10 = new Map<string, number[]>();
  const hourly = (raw.hourly?.time || []).map((time: string, i: number) => {
    const p25 = num(raw.hourly?.pm2_5?.[i]);
    const p10 = num(raw.hourly?.pm10?.[i]);
    const d = time.slice(0, 10);
    if (p25 !== null) byDate.set(d, [...(byDate.get(d) ?? []), p25]);
    if (p10 !== null) byDate10.set(d, [...(byDate10.get(d) ?? []), p10]);
    return { time, pm2_5: p25, pm10: p10, us_aqi: num(raw.hourly?.us_aqi?.[i]) };
  });
  const daily_averages = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-days)
    .map(([date, vals]) => {
      const v10 = byDate10.get(date) ?? [];
      return {
        date,
        avg_pm25: vals.length ? round1(vals.reduce((s, n) => s + n, 0) / vals.length) : null,
        avg_pm10: v10.length ? round1(v10.reduce((s, n) => s + n, 0) / v10.length) : null,
        avg_us_aqi: null,
        max_pm25: vals.length ? round1(Math.max(...vals)) : null,
      };
    });
  return {
    data: {
      location: { name, lat: raw.latitude ?? lat, lon: raw.longitude ?? lon, timezone: raw.timezone },
      days,
      overall_avg_pm25: daily_averages.length ? round1(daily_averages.reduce((s, d) => s + (d.avg_pm25 ?? 0), 0) / daily_averages.length) : null,
      overall_avg_pm10: null,
      weekly_trend: 'Stable',
      comparison_note: `Historical model averages across ${daily_averages.length} day(s) for ${name}.`,
      daily_averages,
      hourly: hourly.slice(-48),
    },
    meta: staticMeta('historical_model_estimate'),
  };
}

function cleanFallbackPlaceName(raw: string): string {
  const ascii = raw.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!ascii) return raw.trim();
  return ascii
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

const FALLBACK_CITY_ALIASES: Record<string, string> = {
  bargatva: 'Bargadwa',
  bargadwa: 'Bargadwa',
  pragadva: 'Bargadwa',
};

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestFallbackLocation(
  lat: number,
  lon: number,
  maxDistanceKm = 250
): (LocationPoint & { distanceKm: number }) | null {
  let best: (LocationPoint & { distanceKm: number }) | null = null;
  for (const city of FALLBACK_CITIES) {
    const distanceKm = haversineKm(lat, lon, city.lat, city.lon);
    if (distanceKm <= maxDistanceKm && (!best || distanceKm < best.distanceKm)) {
      best = { ...city, distanceKm };
    }
  }
  return best;
}

export async function fallbackReverseLookupLocation(lat: number, lon: number): Promise<LocationPoint> {
  const nearest = findNearestFallbackLocation(lat, lon, 250);
  if (nearest && nearest.distanceKm <= 5) {
    return {
      name: nearest.name,
      admin1: nearest.admin1,
      country: nearest.country,
      lat,
      lon,
      timezone: nearest.timezone,
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&format=jsonv2`,
        { signal: controller.signal }
      );
      if (res.ok) {
        const raw = (await res.json()) as {
          address?: {
            village?: string;
            town?: string;
            city?: string;
            suburb?: string;
            neighbourhood?: string;
            county?: string;
            state_district?: string;
            state?: string;
            country?: string;
          };
        };
        const addr = raw.address;
        const locality =
          addr?.village ||
          addr?.town ||
          addr?.city ||
          addr?.suburb ||
          addr?.neighbourhood ||
          addr?.state_district ||
          addr?.state;
        if (locality) {
          const district = addr?.state_district || addr?.county;
          return {
            name: cleanFallbackPlaceName(locality),
            admin1:
              [district ? cleanFallbackPlaceName(district) : undefined, addr?.state ? cleanFallbackPlaceName(addr.state) : undefined]
                .filter(Boolean)
                .join(', ') || undefined,
            country: addr?.country || 'India',
            lat,
            lon,
          };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fall back to nearest curated monitoring location below
  }

  if (nearest) {
    return {
      name: nearest.name,
      admin1: nearest.admin1,
      country: nearest.country,
      lat,
      lon,
      timezone: nearest.timezone,
    };
  }

  return {
    name: `Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
    country: 'India',
    lat,
    lon,
  };
}

export async function fallbackSearchCities(query: string): Promise<LocationPoint[]> {
  const rawCity = query.split(',')[0].trim();
  const cleanQ = FALLBACK_CITY_ALIASES[rawCity.toLowerCase()] || rawCity;
  const local = FALLBACK_CITIES.filter((c) => c.name.toLowerCase().includes(cleanQ.toLowerCase()));
  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanQ)}&count=15&language=en&format=json`);
    if (res.ok) {
      const json = await res.json();
      const mapped = (json.results || []).map((r: Record<string, unknown>) => ({
        name: cleanFallbackPlaceName(String(r.name)),
        country: String(r.country || 'India'),
        admin1: r.admin1 ? cleanFallbackPlaceName(String(r.admin1)) : undefined,
        lat: Number(r.latitude),
        lon: Number(r.longitude),
        timezone: r.timezone ? String(r.timezone) : undefined,
      }));
      if (mapped.length > 0 || local.length > 0) {
        return [...local, ...mapped].slice(0, 10);
      }
    }
    const nomRes = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanQ)}&format=jsonv2&addressdetails=1&limit=6`);
    if (nomRes.ok) {
      const nomJson = (await nomRes.json()) as Array<Record<string, unknown>>;
      return nomJson.map((item) => ({
        name: cleanFallbackPlaceName(String(item.name || String(item.display_name || cleanQ).split(',')[0])),
        country: String((item.address as Record<string, unknown> | undefined)?.country || 'India'),
        admin1: (item.address as Record<string, unknown> | undefined)?.state
          ? cleanFallbackPlaceName(String((item.address as Record<string, unknown>).state))
          : undefined,
        lat: Number(item.lat),
        lon: Number(item.lon),
      }));
    }
  } catch {
    // ignore offline errors
  }
  return local;
}

export function fallbackIndiaHierarchy(): IndiaHierarchyResponse {
  return {
    countries: [{ code: 'IN', name: 'India' }],
    states: [
      { state: 'West Bengal', code: 'WB', center: { lat: 22.98, lon: 87.85 }, places: [FALLBACK_CITIES[0]] },
      { state: 'Delhi', code: 'DL', center: { lat: 28.61, lon: 77.21 }, places: [FALLBACK_CITIES[1]] },
      { state: 'Maharashtra', code: 'MH', center: { lat: 19.75, lon: 75.71 }, places: [FALLBACK_CITIES[2]] },
      { state: 'Karnataka', code: 'KA', center: { lat: 15.31, lon: 75.71 }, places: [FALLBACK_CITIES[3]] },
      { state: 'Tamil Nadu', code: 'TN', center: { lat: 11.12, lon: 78.65 }, places: [FALLBACK_CITIES[4]] },
      { state: 'Telangana', code: 'TG', center: { lat: 18.11, lon: 79.01 }, places: [FALLBACK_CITIES[5]] },
    ],
  };
}

export async function fallbackCompareCities(locations?: LocationPoint[]): Promise<{ data: { comparisons: CityComparisonItem[] }; meta: ApiMeta }> {
  const targets = locations && locations.length > 0 ? locations.slice(0, 5) : FALLBACK_CITIES.slice(0, 4);
  const comparisons = await Promise.all(
    targets.map(async (loc) => {
      const b = await fetchDirectOpenMeteo(loc.lat, loc.lon);
      return {
        name: loc.name,
        lat: b.latitude,
        lon: b.longitude,
        timezone: b.timezone,
        current: b.current,
        weather: b.weather,
        trend: 'Stable' as const,
        fetched_at: new Date().toISOString(),
        cache_hit: false,
        stale: false,
      };
    })
  );
  return { data: { comparisons }, meta: staticMeta() };
}

export function fallbackGetPreferences(userId: string): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return JSON.parse(raw) as UserPreferences;
  } catch { /* ignore */ }
  return {
    user_id: userId,
    preferred_location: FALLBACK_CITIES[0],
    activity_type: 'Cycle',
    activity_duration: 2,
    pm25_threshold: 60,
    saved_locations: [{ ...FALLBACK_CITIES[0], id: '22.57_88.36', tag: 'Home' }],
    updated_at: new Date().toISOString(),
  };
}

export function fallbackSavePreferences(prefs: Partial<UserPreferences> & { user_id: string }): UserPreferences {
  const current = fallbackGetPreferences(prefs.user_id);
  const next: UserPreferences = { ...current, ...prefs, updated_at: new Date().toISOString() };
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

function readAllFallbackAlerts(): AlertRule[] {
  try {
    const raw = localStorage.getItem(ALERTS_KEY);
    return raw ? (JSON.parse(raw) as AlertRule[]) : [];
  } catch {
    return [];
  }
}

export function fallbackListAlerts(userId?: string): AlertRule[] {
  const all = readAllFallbackAlerts();
  return userId ? all.filter((a) => a.user_id === userId) : all;
}

export function fallbackSaveAlert(input: {
  user_id: string;
  location_name: string;
  lat: number;
  lon: number;
  pollutant: AlertPollutant;
  condition?: AlertCondition;
  activity_name?: string;
  time_window_start?: string;
  time_window_end?: string;
  threshold: number;
  notification_destination: string;
  mobile_destination?: string;
}): AlertRule {
  const list = readAllFallbackAlerts();
  const rule: AlertRule = {
    alert_id: crypto.randomUUID(),
    ...input,
    condition: input.condition ?? 'below',
    enabled: true,
    sns_subscription_arn: null,
    sms_subscription_arn: null,
    last_triggered_at: null,
    created_at: new Date().toISOString(),
  };
  try { localStorage.setItem(ALERTS_KEY, JSON.stringify([rule, ...list])); } catch { /* ignore */ }
  return rule;
}

export function fallbackDeleteAlert(alertId: string, userId?: string): boolean {
  const list = readAllFallbackAlerts();
  const next = list.filter((a) => !(a.alert_id === alertId && (!userId || a.user_id === userId)));
  try { localStorage.setItem(ALERTS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next.length !== list.length;
}

function isClockInSlotFallback(hhmm: string, start: string, end: string): boolean {
  return start <= end ? hhmm >= start && hhmm <= end : hhmm >= start || hhmm <= end;
}

function fmt12Fallback(hhmm: string): string {
  const [hStr, mStr = '00'] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export async function fallbackEvaluateAlerts(userId?: string): Promise<AlertEvaluationItem[]> {
  const rules = fallbackListAlerts(userId);
  const out: AlertEvaluationItem[] = [];
  for (const r of rules) {
    const [aq, fc] = await Promise.all([
      fallbackAirQuality(r.lat, r.lon, r.location_name),
      r.time_window_start && r.time_window_end
        ? fallbackForecast(r.lat, r.lon, r.location_name, 24)
        : Promise.resolve(null),
    ]);

    const condition: AlertCondition = r.condition ?? 'above';
    let val = r.pollutant === 'pm2_5' ? aq.data.current.pm2_5 : r.pollutant === 'pm10' ? aq.data.current.pm10 : aq.data.current.us_aqi;
    let triggered = val !== null && (condition === 'below' ? val < r.threshold : val > r.threshold);
    let matchedSlotHours: string[] | undefined;

    if (r.time_window_start && r.time_window_end && fc?.data.hourly) {
      const slotPts = fc.data.hourly.slice(0, 24).filter((pt) =>
        isClockInSlotFallback(pt.time.slice(11, 16), r.time_window_start!, r.time_window_end!)
      );
      const readPt = (p: HourlyForecastPoint) =>
        r.pollutant === 'pm2_5' ? p.pm2_5 : r.pollutant === 'pm10' ? p.pm10 : p.us_aqi;
      const matches = slotPts.filter((p) => {
        const pv = readPt(p);
        return pv !== null && (condition === 'below' ? pv < r.threshold : pv > r.threshold);
      });
      if (matches.length > 0) {
        const mVals = matches.map(readPt).filter((x): x is number => x !== null);
        val = condition === 'below' ? Math.min(...mVals) : Math.max(...mVals);
        triggered = true;
        matchedSlotHours = matches.map((p) => p.time);
      } else {
        const sVals = slotPts.map(readPt).filter((x): x is number => x !== null);
        if (sVals.length > 0) {
          val = condition === 'below' ? Math.min(...sVals) : Math.max(...sVals);
        }
        triggered = false;
      }
    }

    const metric = r.pollutant === 'pm2_5' ? 'PM2.5' : r.pollutant === 'pm10' ? 'PM10' : 'US AQI';
    const activity = r.activity_name?.trim() || 'your activity';
    const slotText =
      r.time_window_start && r.time_window_end
        ? ` (${fmt12Fallback(r.time_window_start)} – ${fmt12Fallback(r.time_window_end)})`
        : '';
    const preview =
      triggered && val !== null
        ? condition === 'below'
          ? `Clear Air Window — Right Time Alert!\nGood news!${slotText ? ` During ${slotText.slice(2, -1)}, air looks ready` : ' Now is a great time'} for ${activity} in ${r.location_name}. ${metric} is ${val.toFixed(1)} (below ${r.threshold}).`
          : `Clear Air Window — Air Alert\nHeads up for ${activity}${slotText} in ${r.location_name}: ${metric} is ${val.toFixed(1)} (above ${r.threshold}).`
        : undefined;
    out.push({
      alert_id: r.alert_id,
      location_name: r.location_name,
      activity_name: r.activity_name,
      time_window_start: r.time_window_start,
      time_window_end: r.time_window_end,
      matched_slot_hours: matchedSlotHours,
      pollutant: r.pollutant,
      condition,
      threshold: r.threshold,
      current_value: val,
      triggered,
      sns_published: false,
      sms_published: false,
      email_published: false,
      email_provider: 'local',
      sms_provider: 'local',
      delivery_note: 'Active inside the Clear Air Window web application.',
      preview_text: preview,
      message: triggered
        ? condition === 'below'
          ? `Right time for ${activity}${slotText}! ${metric} in ${r.location_name} is ${val?.toFixed(1)} (below your ${r.threshold} goal).`
          : `Caution for ${activity}${slotText}: ${metric} in ${r.location_name} is ${val?.toFixed(1)} (above ${r.threshold}).`
        : condition === 'below'
          ? `Waiting${slotText}: ${metric} in ${r.location_name} is ${val?.toFixed(1) ?? 'N/A'} (goal: below ${r.threshold} for ${activity}).`
          : `${metric} in ${r.location_name}${slotText} (${val?.toFixed(1) ?? 'N/A'}) is safely within ${r.threshold}.`,
    });
  }
  return out;
}

const FALLBACK_HINDI_CITIES: Record<string, string> = {
  'नई दिल्ली': 'New Delhi',
  दिल्ली: 'Delhi',
  मुंबई: 'Mumbai',
  बेंगलुरु: 'Bengaluru',
  कोलकाता: 'Kolkata',
  गोरखपुर: 'Gorakhpur',
  बरगदवा: 'Bargadwa',
  लखनऊ: 'Lucknow',
  जयपुर: 'Jaipur',
  पटना: 'Patna',
  वाराणसी: 'Varanasi',
  नोएडा: 'Noida',
  हैदराबाद: 'Hyderabad',
  चेन्नई: 'Chennai',
  पुणे: 'Pune',
  लंदन: 'London',
  पेरिस: 'Paris',
  टोक्यो: 'Tokyo',
  दुबई: 'Dubai',
  न्यूयॉर्क: 'New York',
  बर्गामा: 'Bergama',
};

const FALLBACK_STOPWORDS = new Set([
  'the', 'a', 'an', 'my', 'our', 'today', 'tonight', 'tomorrow', 'now', 'morning', 'afternoon',
  'evening', 'night', 'winter', 'summer', 'christmas', 'weather', 'forecast', 'aqi', 'pm2.5',
  'pm10', 'air', 'quality', 'pollution', 'temperature', 'rain', 'kids', 'kid', 'children', 'child',
  'elder', 'elders', 'elderly', 'seniors', 'parents', 'walk', 'run', 'jog', 'cycling', 'party',
  'picnic', 'play', 'english', 'hindi', 'outdoor', 'outside', 'indoors', 'home', 'school', 'office',
  'hours', 'hour', 'time', 'clean', 'there', 'here', 'area', 'city', 'place',
]);

function extractFallbackMentionedCity(
  question: string,
  currentName: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>
): string | null {
  const toTitle = (s: string) =>
    s
      .trim()
      .split(/\s+/)
      .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(' ');
  const found: string[] = [];
  for (const [hi, en] of Object.entries(FALLBACK_HINDI_CITIES)) {
    if (question.includes(hi)) found.push(en);
  }
  const regexes = [
    /\b(?:of|in|at|for|near|around|about|visiting|visit)\s+([A-Za-z][A-Za-z\s.'-]{1,32}?)(?=\s+(?:today|tonight|tomorrow|right now|now|for|with|and|or|vs|is|are|can|please)\b|[?!.,]|$)/gi,
    /\b([A-Za-z][A-Za-z.'-]{1,22})\s+(?:forecast|weather|aqi|air quality|pollution)\b/gi,
  ];
  for (const rx of regexes) {
    for (const m of question.matchAll(rx)) {
      const cleaned = (m[1] || '').trim().replace(/^(?:the|a|an)\s+/i, '').trim();
      const lower = cleaned.toLowerCase();
      if (cleaned.length >= 2 && !FALLBACK_STOPWORDS.has(lower) && !lower.split(/\s+/).every((w) => FALLBACK_STOPWORDS.has(w))) {
        found.push(toTitle(cleaned));
      }
    }
  }
  if (found.length === 0) {
    const residual = question
      .replace(/[?!.,।]/g, ' ')
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => /^[A-Za-z][A-Za-z'-]{1,24}$/.test(w) && !FALLBACK_STOPWORDS.has(w.toLowerCase()) && !['what', 'is', 'are', 'tell', 'me', 'check', 'show', 'find', 'give', 'get', 'about', 'how', 'the', 'of', 'in', 'for', 'at', 'on', 'to', 'from', 'with', 'and', 'or', 'vs', 'by', 'can', 'should', 'would'].includes(w.toLowerCase()));
    if (residual.length >= 1 && residual.length <= 2) {
      found.push(toTitle(residual.join(' ')));
    }
  }
  const cur = currentName.trim().toLowerCase();
  const diff = found.find((c) => c.toLowerCase() !== cur && !cur.includes(c.toLowerCase()));
  if (diff) return diff;
  if (found.length > 0) return found[0];
  if (history?.length && /\b(there|that place|that city)\b|वहाँ/i.test(question)) {
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i]?.role === 'user') {
        const prev = extractFallbackMentionedCity(history[i].text, '', []);
        if (prev) return prev;
      }
    }
  }
  return null;
}

export async function fallbackAskAssistant(
  question: string,
  lat: number,
  lon: number,
  name: string,
  duration: 1 | 2 | 3,
  language: 'auto' | 'en' | 'hi' = 'auto',
  userName?: string,
  history?: Array<{ role: 'user' | 'assistant'; text: string }>,
  comparisonContext?: TwoPinComparisonSnapshot
): Promise<{ data: AssistantResponse; meta: ApiMeta }> {
  let targetLat = lat;
  let targetLon = lon;
  let targetName = name;
  let resolvedLocation: LocationPoint | undefined;

  const mentioned = extractFallbackMentionedCity(question, name, history);
  const resolvedMentioned = mentioned ? (FALLBACK_CITY_ALIASES[mentioned.toLowerCase()] || mentioned) : null;
  if (resolvedMentioned && resolvedMentioned.toLowerCase() !== name.trim().toLowerCase()) {
    const localCity = FALLBACK_CITIES.find((c) => c.name.toLowerCase() === resolvedMentioned.toLowerCase());
    if (localCity) {
      targetLat = localCity.lat;
      targetLon = localCity.lon;
      targetName = localCity.name;
      resolvedLocation = localCity;
    } else {
      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(resolvedMentioned)}&count=3&language=en&format=json`
        );
        if (geoRes.ok) {
          const geoJson = (await geoRes.json()) as {
            results?: Array<{ name: string; country?: string; admin1?: string; latitude: number; longitude: number; timezone?: string }>;
          };
          const hit = geoJson.results?.[0];
          if (hit) {
            targetLat = hit.latitude;
            targetLon = hit.longitude;
            targetName = hit.name;
            resolvedLocation = {
              name: hit.name,
              country: hit.country,
              admin1: hit.admin1,
              lat: hit.latitude,
              lon: hit.longitude,
              timezone: hit.timezone,
            };
          }
        }
      } catch {
        // keep current location if geocoding fails offline
      }
    }
  }

  const [aq, rec] = await Promise.all([
    fallbackAirQuality(targetLat, targetLon, targetName),
    fallbackRecommendations(targetLat, targetLon, targetName, duration),
  ]);
  const top = rec.data.recommendations[0];
  const q = question.toLowerCase();
  const isHindi =
    language === 'hi' ||
    (language === 'auto' &&
      (/[\u0900-\u097F]/.test(question) ||
        /\b(kya|kab|kaise|kyun|aaj|kal|bahar|hawa|pradushan|saaf|samay|namaste|batao)\b/i.test(q)));

  const pm = aq.data.current.pm2_5 !== null ? `${aq.data.current.pm2_5.toFixed(1)} µg/m³` : 'N/A';
  const aqiNum = aq.data.current.us_aqi;
  const aqi = aqiNum !== null ? Math.round(aqiNum) : 'N/A';
  const temp = aq.data.weather.temperature_2m !== null ? `${aq.data.weather.temperature_2m.toFixed(1)}°C` : 'N/A';
  const wind = aq.data.weather.wind_speed_10m !== null ? `${aq.data.weather.wind_speed_10m.toFixed(1)} km/h` : 'N/A';
  const slot = top ? `${top.start.slice(11, 16)} to ${top.end.slice(11, 16)} (${top.average_pm25.toFixed(1)} µg/m³)` : '';
  const greetHi = userName ? `${userName} जी 🌸` : 'दोस्त 🌸';
  const greetEn = userName ? `Hi ${userName}` : 'Hey there';

  let answer: string;
  if (
    comparisonContext &&
    /(?:\bcompare\b|\bcomparison\b|\bbetween\b|\bvs\.?\b|\bversus\b|\blocation\s*[ab]\b|\bpin\s*[ab]\b|\btwo\s*locations?\b|\bboth\s*(?:locations?|places|pins)\b|\bwhich\s*(?:is|has|place|location|spot|ground)\b|तुलना|दोनों|में\s*से\s*(?:कहाँ|कौन)|लोकेशन\s*[ab])/i.test(
      question
    )
  ) {
    const win = comparisonContext.winnerId === 'pin-b' ? comparisonContext.pinB : comparisonContext.pinA;
    const lose = comparisonContext.winnerId === 'pin-b' ? comparisonContext.pinA : comparisonContext.pinB;
    const winScore =
      comparisonContext.timeMode === 'slot' && win.projectedAvgAqi !== undefined
        ? win.projectedAvgAqi
        : win.estimatedAqi;
    const loseScore =
      comparisonContext.timeMode === 'slot' && lose.projectedAvgAqi !== undefined
        ? lose.projectedAvgAqi
        : lose.estimatedAqi;
    answer = isHindi
      ? `${greetHi}, ${comparisonContext.windowLabel} के लिए ${win.name} ज्यादा साफ और भरोसेमंद है ✨🌿 (~${winScore} AQI, ${win.confidencePct}% भरोसा), जबकि ${lose.name} (~${loseScore} AQI, ${lose.confidencePct}% भरोसा) है 📍।`
      : `${greetEn} 🌸, for ${comparisonContext.windowLabel}, ${win.name} is cleaner and more reliable ✨🌿 (~${winScore} AQI, ${win.confidencePct}% reliability) compared to ${lose.name} (${
          lose.tier === 'UNVERIFIED' ? `${lose.rangeLow}–${lose.rangeHigh} AQI range` : `~${loseScore} AQI`
        }, ${lose.confidencePct}% reliability) 📍.`;
  } else if (isHindi) {
    if (/बच्च|खेल|bachch|kid|child|play/.test(q)) {
      answer =
        aqiNum !== null && aqiNum > 150
          ? `${greetHi}, ${targetName} में अभी US AQI ${aqi} थोड़ा भारी है 🌫️, इसलिए बच्चों के लिए अभी घर में प्यार से खेलना ज़्यादा सुरक्षित रहेगा 🧸।${slot ? ` सबसे साफ समय ${slot} रहेगा 🌿।` : ''}`
          : `${greetHi}, अच्छी खबर है! ${targetName} में US AQI ${aqi} है, तो बच्चे खुशी से बाहर खेल सकते हैं 🎈☀️${slot ? ` — सबसे ताज़ा समय ${slot} रहेगा 🌿` : ''}।`;
    } else if (/बुजुर्ग|दादा|दादी|bujurg|elder|senior/.test(q)) {
      answer = `${greetHi}, ${targetName} में अभी US AQI ${aqi} और तापमान ${temp} है 🌤️। बुजुर्ग आराम से टहलने के लिए${slot ? ` ${slot} का साफ समय चुन सकते हैं 🚶🏽‍♂️🌿` : ' हल्का टहल सकते हैं 🌸'}।`;
    } else if (/पार्टी|party|picnic|पिकनिक/.test(q)) {
      answer = `${targetName} में पार्टी के लिए तापमान ${temp} और PM2.5 ${pm} है 🎉।${aqiNum !== null && aqiNum > 150 ? ' हवा भारी होने से इनडोर या ढकी जगह ज़्यादा आरामदायक रहेगी ✨।' : ' मौसम प्यारा और मज़ेदार लग रहा है ✨🌸।'}`;
    } else {
      answer = `${greetHi}, ${targetName} में अभी PM2.5 स्तर ${pm}, US AQI ${aqi} और तापमान ${temp} है 🌤️।${slot ? ` बाहर जाने के लिए सबसे प्यारा और साफ समय ${slot} है 🌿✨।` : ''}`;
    }
  } else if (/kid|child|play|park/.test(q)) {
    answer =
      aqiNum !== null && aqiNum > 150
        ? `${greetEn} 💙, air quality in ${targetName} is ${aq.data.current.us_aqi_category.label} (US AQI ${aqi}) 🌫️, so cozy indoor play is kinder on little lungs right now 🧸.${slot ? ` If going out briefly, ${slot} looks cleanest 🌿.` : ''}`
        : `Good news${userName ? `, ${userName}` : ''}! 🌿 Air quality in ${targetName} is ${aq.data.current.us_aqi_category.label} (US AQI ${aqi}) ☀️. Kids can happily play outside${slot ? `, with ${slot} being cleanest ✨` : ''}!`;
  } else if (/elder|senior|grandparent/.test(q)) {
    answer = `${greetEn} 🌸, in ${targetName}, US AQI is ${aqi} and temperature is ${temp}. For elderly family members,${slot ? ` ${slot} is the calmest, cleanest window for a gentle walk 🚶🏽‍♂️🌿` : ' a short, easy stroll works nicely ✨'}.`;
  } else if (/party|picnic|rooftop|event/.test(q)) {
    answer = `Sounds lovely! 🎉 In ${targetName}, temperature is ${temp} and PM2.5 is ${pm} (US AQI ${aqi}) 🌤️.${aqiNum !== null && aqiNum > 150 ? ' A cozy indoor or covered space would be much more comfortable right now ✨.' : ' Conditions look bright and welcoming for your gathering ✨🌸!'}`;
  } else if (/weather|rain|cold|temp|jacket/.test(q)) {
    answer = `${targetName} is currently ${temp} 🌡️ with ${aq.data.weather.relative_humidity_2m ?? 'N/A'}% humidity and wind at ${wind} 💨.`;
  } else {
    answer = `${greetEn} 🌸, ${targetName} currently has PM2.5 at ${pm} (US AQI ${aqi}, ${aq.data.current.us_aqi_category.label}) and temperature ${temp} 🌤️.${slot ? ` The cleanest ${duration}-hour window today is ${slot} 🌿✨.` : ''}`;
  }
  return {
    data: {
      answer,
      language: isHindi ? 'hi' : 'en',
      provider: 'grounded-local-engine',
      model_id: 'browser-fallback-v3',
      grounded_facts: [
        `Current PM2.5 (${targetName}): ${pm}`,
        `Wind: ${wind}`,
      ],
      disclaimer: isHindi
        ? 'लाइव Open-Meteo मॉडल डेटा पर आधारित; चिकित्सीय सलाह नहीं।'
        : 'Grounded strictly on live Open-Meteo model readings; not medical advice.',
      resolved_location: resolvedLocation,
    },
    meta: staticMeta(),
  };
}
