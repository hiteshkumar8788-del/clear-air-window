import type { CpcbStationReading, LocationPoint } from '../types/api';
import {
  WINTER_DIURNAL_CURVE,
  haversineKm,
  pm25ToIndiaAQI,
  type StationReading,
  type TargetLocation,
} from './aqiEngine';

const STATION_CACHE_KEY = 'clear_air_window_station_cache_v1';

export interface ComparisonDataBundle {
  mode: 'demo' | 'live';
  locations: TargetLocation[];
  stations: StationReading[];
  nowMs: number;
  nowHourOverride?: number;
  hourlyForecastAqiByTarget: Record<string, number[]>;
  sourceSummary: string;
  usedCachedStations: boolean;
}

/** Moves (lat, lng) by distanceKm along bearingDeg for accurate spatial testing/sampling. */
export function offsetCoords(lat: number, lng: number, distanceKm: number, bearingDeg: number) {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lng * Math.PI) / 180;
  const d = distanceKm / R;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
  return {
    lat: Number(((lat2 * 180) / Math.PI).toFixed(5)),
    lng: Number(((lon2 * 180) / Math.PI).toFixed(5)),
  };
}

/**
 * General uncertainty comparison benchmark (17:00 IST, +35% regional drift):
 * Location 1 (station 0.2 km, 5m ago) vs Location 3 (2 disagreeing sensors) vs Location 2 (station 8.0 km, 4 hr stale).
 */
export function createUncertaintyDemoScenario(
  nowMs: number = Date.UTC(2026, 11, 20, 11, 30, 0) // 17:00 IST
): ComparisonDataBundle {
  const anchorLat = 28.6139;
  const anchorLng = 77.209;
  const fourHoursAgoMs = nowMs - 4 * 3_600_000;

  const loc1Pos = { lat: anchorLat, lng: anchorLng };
  const loc3Pos = offsetCoords(anchorLat, anchorLng, 24, 45);
  const loc2Pos = offsetCoords(anchorLat, anchorLng, 24, 225);

  const locations: TargetLocation[] = [
    {
      id: 'loc-1',
      name: 'Location 1 · Station Next Door (0.2 km · Live)',
      location: loc1Pos,
    },
    {
      id: 'loc-3',
      name: 'Location 3 · Dual Nearby Sensors Disagreement',
      location: loc3Pos,
    },
    {
      id: 'loc-2',
      name: 'Location 2 · Distant & Stale Station (8.0 km · 4 hr old)',
      location: loc2Pos,
    },
  ];

  const stations: StationReading[] = [
    {
      id: 'st-loc1',
      name: 'Monitoring Station Alpha',
      location: offsetCoords(loc1Pos.lat, loc1Pos.lng, 0.2, 45),
      aqi: 220,
      pm25: 96,
      sourceLabel: 'Reference Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 5 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 220 / 1.35 }],
    },
    {
      id: 'st-loc3-a',
      name: 'Monitoring Station West',
      location: offsetCoords(loc3Pos.lat, loc3Pos.lng, 1.5, 290),
      aqi: 170,
      pm25: 81,
      sourceLabel: 'Urban Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 20 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 170 / 1.35 }],
    },
    {
      id: 'st-loc3-b',
      name: 'Monitoring Station East',
      location: offsetCoords(loc3Pos.lat, loc3Pos.lng, 2.0, 95),
      aqi: 230,
      pm25: 99,
      sourceLabel: 'Urban Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 30 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 230 / 1.35 }],
    },
    {
      id: 'st-loc2',
      name: 'Regional Outskirts Station (Stale)',
      location: offsetCoords(loc2Pos.lat, loc2Pos.lng, 8.0, 210),
      aqi: 140,
      pm25: 72,
      sourceLabel: 'Distant Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 4 * 3_600_000,
    },
  ];

  const refHour = 17;
  const diurnalHourly = WINTER_DIURNAL_CURVE.map((mult) =>
    Math.round(220 * (mult / WINTER_DIURNAL_CURVE[refHour]))
  );

  return {
    mode: 'demo',
    locations,
    stations,
    nowMs,
    nowHourOverride: refHour,
    hourlyForecastAqiByTarget: {
      'loc-1': diurnalHourly,
      'loc-3': diurnalHourly,
      'loc-2': diurnalHourly,
    },
    sourceSummary: 'Reference Uncertainty Scenario (Station Next Door vs Far & Stale Monitor)',
    usedCachedStations: false,
  };
}

function saveStationCache(cacheKey: string, stations: StationReading[]) {
  try {
    localStorage.setItem(
      STATION_CACHE_KEY,
      JSON.stringify({ cacheKey, savedAtMs: Date.now(), stations })
    );
  } catch {
    // ignore storage errors
  }
}

function loadStationCache(cacheKey: string): StationReading[] | null {
  try {
    const raw = localStorage.getItem(STATION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      cacheKey?: string;
      savedAtMs?: number;
      stations?: StationReading[];
    };
    if (parsed.cacheKey !== cacheKey || !Array.isArray(parsed.stations)) return null;
    if (parsed.savedAtMs && Date.now() - parsed.savedAtMs > 12 * 3_600_000) return null;
    return parsed.stations;
  } catch {
    return null;
  }
}

function parseOpenMeteoTime(rawTime: string, offsetMs: number): number {
  const isoStr = rawTime.length === 16 ? `${rawTime}:00Z` : `${rawTime}Z`;
  return Date.parse(isoStr) - offsetMs;
}

async function fetchOpenMeteoStationAndForecast(
  lat: number,
  lon: number,
  stationName: string,
  stationId: string,
  distanceOffsetKm = 0,
  simulateStaleHours = 0
): Promise<{
  station: StationReading | null;
  hourlyForecastAqi: number[];
}> {
  // Query actual station point (either directly at coordinate or offset by distanceOffsetKm, e.g. 5 km away)
  const stCoords =
    distanceOffsetKm > 0 ? offsetCoords(lat, lon, distanceOffsetKm, 75) : { lat, lng: lon };

  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${stCoords.lat.toFixed(4)}&longitude=${stCoords.lng.toFixed(4)}&current=pm2_5&hourly=pm2_5&past_days=1&forecast_days=2&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Open-Meteo Air Quality failed (${res.status})`);
  }
  const r = (await res.json()) as {
    current?: { time?: string; pm2_5?: number | null };
    hourly?: { time?: string[]; pm2_5?: Array<number | null> };
    utc_offset_seconds?: number;
  };

  const nowMs = Date.now();
  const offsetMs = (r.utc_offset_seconds ?? 0) * 1000;
  const times = r.hourly?.time ?? [];
  const pms = r.hourly?.pm2_5 ?? [];

  const hourlyForecastAqi = new Array<number>(24).fill(0);
  const counts = new Array<number>(24).fill(0);
  const history: Array<{ timestampMs: number; aqi: number }> = [];

  for (let i = 0; i < times.length; i++) {
    const val = pms[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const hr = Number(times[i].slice(11, 13));
    if (Number.isInteger(hr) && hr >= 0 && hr <= 23 && counts[hr] === 0) {
      hourlyForecastAqi[hr] = pm25ToIndiaAQI(val);
      counts[hr] = 1;
    }
    const parsedMs = parseOpenMeteoTime(times[i], offsetMs);
    if (Number.isFinite(parsedMs) && parsedMs <= nowMs) {
      history.push({ timestampMs: parsedMs, aqi: pm25ToIndiaAQI(val) });
    }
  }
  for (let h = 0; h < 24; h++) {
    if (counts[h] === 0) {
      hourlyForecastAqi[h] = pm25ToIndiaAQI(60 * WINTER_DIURNAL_CURVE[h]);
    }
  }

  let readingTimestampMs = r.current?.time
    ? Math.min(parseOpenMeteoTime(r.current.time, offsetMs), nowMs)
    : nowMs - 15 * 60_000;
  if (!Number.isFinite(readingTimestampMs)) readingTimestampMs = nowMs - 15 * 60_000;

  let chosenPm = r.current?.pm2_5 ?? null;

  // If simulating a stale station (e.g., 4 hours ago), look up the real reading from ~simulateStaleHours ago
  if (simulateStaleHours > 0 && history.length > 0) {
    const targetMs = nowMs - simulateStaleHours * 3_600_000;
    const closestPast = [...history].sort(
      (a, b) => Math.abs(a.timestampMs - targetMs) - Math.abs(b.timestampMs - targetMs)
    )[0];
    if (closestPast) {
      readingTimestampMs = targetMs;
      return {
        station: {
          id: stationId,
          name: stationName,
          location: stCoords,
          aqi: closestPast.aqi,
          sourceLabel: `Station ${distanceOffsetKm} km away (${simulateStaleHours}h old reading)`,
          dataKind: 'model_grid',
          timestampMs: readingTimestampMs,
        },
        hourlyForecastAqi,
      };
    }
  }

  const station: StationReading | null =
    typeof chosenPm === 'number' && Number.isFinite(chosenPm)
      ? {
          id: stationId,
          name: stationName,
          location: stCoords,
          aqi: pm25ToIndiaAQI(chosenPm),
          pm25: Number(chosenPm.toFixed(1)),
          sourceLabel: 'Open-Meteo Live Model',
          dataKind: 'model_grid',
          timestampMs: readingTimestampMs,
          history,
        }
      : null;

  return { station, hourlyForecastAqi };
}

async function fetchOptionalWaqiNearby(
  lat: number,
  lon: number,
  token: string
): Promise<StationReading[]> {
  const dLat = 0.14;
  const dLon = 0.15;
  const url = `https://api.waqi.info/v2/map/bounds?latlng=${(lat - dLat).toFixed(4)},${(lon - dLon).toFixed(4)},${(lat + dLat).toFixed(4)},${(lon + dLon).toFixed(4)}&token=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = (await res.json()) as {
    status?: string;
    data?: Array<{
      uid: number;
      lat: number;
      lon: number;
      aqi: string;
      station?: { name?: string; time?: string };
    }>;
  };
  if (json.status !== 'ok' || !Array.isArray(json.data)) return [];

  const stations: StationReading[] = [];
  for (const item of json.data) {
    const aqiNum = Number(item.aqi);
    if (!Number.isFinite(aqiNum) || aqiNum <= 0) continue;
    const parsedTime = item.station?.time ? Date.parse(item.station.time) : Date.now() - 30 * 60_000;
    stations.push({
      id: `waqi-${item.uid}`,
      name: item.station?.name || `WAQI Station #${item.uid}`,
      location: { lat: item.lat, lng: item.lon },
      aqi: Math.round(aqiNum),
      sourceLabel: 'WAQI Physical Monitor',
      dataKind: 'station',
      timestampMs: Number.isFinite(parsedTime) ? parsedTime : Date.now() - 30 * 60_000,
    });
  }
  return stations;
}

function mapCpcbForTarget(cpcbStations: CpcbStationReading[], center: LocationPoint): StationReading[] {
  const out: StationReading[] = [];
  for (const st of cpcbStations) {
    if (st.pollutant_avg === null || !Number.isFinite(st.pollutant_avg)) continue;
    const dist = haversineKm({ lat: center.lat, lng: center.lon }, { lat: st.latitude, lng: st.longitude });
    if (dist > 20) continue;
    const parsedMs = st.last_update ? Date.parse(st.last_update) : NaN;
    out.push({
      id: `cpcb-${st.id}`,
      name: st.station_name,
      location: { lat: st.latitude, lng: st.longitude },
      aqi:
        st.pollutant_id.toUpperCase() === 'PM2.5'
          ? pm25ToIndiaAQI(st.pollutant_avg)
          : Math.round(st.pollutant_avg),
      pm25: st.pollutant_id.toUpperCase() === 'PM2.5' ? st.pollutant_avg : undefined,
      sourceLabel: 'CPCB / data.gov.in',
      dataKind: 'station',
      timestampMs: Number.isFinite(parsedMs) ? parsedMs : Date.now() - 45 * 60_000,
    });
  }
  return out;
}

export async function fetchTwoLocationComparison(params: {
  location1: LocationPoint;
  location2: LocationPoint;
  loc2DistanceKmOverride?: number;
  loc2StaleHoursOverride?: number;
  cpcbStations?: CpcbStationReading[];
  waqiToken?: string;
}): Promise<ComparisonDataBundle> {
  const nowMs = Date.now();
  const target1: TargetLocation = {
    id: 'loc-1',
    name: `${params.location1.name} (Location 1)`,
    location: { lat: params.location1.lat, lng: params.location1.lon },
  };
  const target2: TargetLocation = {
    id: 'loc-2',
    name: `${params.location2.name} (Location 2)`,
    location: { lat: params.location2.lat, lng: params.location2.lon },
  };

  const loc2Dist = params.loc2DistanceKmOverride ?? 5.0;
  const loc2Stale = params.loc2StaleHoursOverride ?? 0;

  const cacheKey = `${params.location1.lat.toFixed(2)}_${params.location1.lon.toFixed(2)}__${params.location2.lat.toFixed(2)}_${params.location2.lon.toFixed(2)}__${loc2Dist}_${loc2Stale}`;

  const realStations: StationReading[] = [];
  if (params.cpcbStations?.length) {
    realStations.push(
      ...mapCpcbForTarget(params.cpcbStations, params.location1),
      ...mapCpcbForTarget(params.cpcbStations, params.location2)
    );
  }
  if (params.waqiToken?.trim()) {
    const [w1, w2] = await Promise.all([
      fetchOptionalWaqiNearby(params.location1.lat, params.location1.lon, params.waqiToken.trim()).catch(() => []),
      fetchOptionalWaqiNearby(params.location2.lat, params.location2.lon, params.waqiToken.trim()).catch(() => []),
    ]);
    realStations.push(...w1, ...w2);
  }

  let hourly1 = WINTER_DIURNAL_CURVE.map((m) => Math.round(90 * m));
  let hourly2 = hourly1;
  let fallbackStations: StationReading[] = [];
  let usedCachedStations = false;

  try {
    const [r1, r2] = await Promise.all([
      fetchOpenMeteoStationAndForecast(
        params.location1.lat,
        params.location1.lon,
        `${params.location1.name} Local Monitor`,
        'st-loc1',
        0.2,
        0
      ),
      fetchOpenMeteoStationAndForecast(
        params.location2.lat,
        params.location2.lon,
        loc2Dist > 0
          ? `${params.location2.name} Remote Station (${loc2Dist} km away)`
          : `${params.location2.name} Local Monitor`,
        'st-loc2',
        loc2Dist,
        loc2Stale
      ),
    ]);
    hourly1 = r1.hourlyForecastAqi;
    hourly2 = r2.hourlyForecastAqi;
    if (r1.station) fallbackStations.push(r1.station);
    if (r2.station) fallbackStations.push(r2.station);
  } catch {
    const cached = loadStationCache(cacheKey);
    if (cached) {
      fallbackStations = cached;
      usedCachedStations = true;
    }
  }

  const dedupedReal = Array.from(new Map(realStations.map((s) => [s.id, s])).values());
  const usingPhysical = dedupedReal.length >= 2 && loc2Dist === 0 && loc2Stale === 0;
  const activeStations = usingPhysical ? dedupedReal : fallbackStations;

  if (activeStations.length > 0 && !usedCachedStations) {
    saveStationCache(cacheKey, activeStations);
  }

  const sourceSummary = usingPhysical
    ? `Live Physical Stations (${dedupedReal.length}) + Open-Meteo Forecast`
    : usedCachedStations
      ? 'Cached Station Fallback (Staleness Tracked)'
      : `Live Open-Meteo Model · Location 1 (0.2 km) vs Location 2 (${loc2Dist} km${loc2Stale > 0 ? `, ${loc2Stale}h old` : ''})`;

  return {
    mode: 'live',
    locations: [target1, target2],
    stations: activeStations,
    nowMs,
    hourlyForecastAqiByTarget: {
      'loc-1': hourly1,
      'loc-2': hourly2,
    },
    sourceSummary,
    usedCachedStations,
  };
}
