import { searchCities } from '../services/apiClient';
import type {
  CpcbStationReading,
  LocationPoint,
  TwoPinComparisonSnapshot,
} from '../types/api';
import {
  WINTER_DIURNAL_CURVE,
  haversineKm,
  MODEL_CONFIG,
  pm25ToIndiaAQI,
  rankLocations,
  rankLocationsForTimeSlot,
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

export interface PinMapDataBundle {
  mode: 'demo' | 'live';
  pinA: { lat: number; lng: number };
  pinB: { lat: number; lng: number };
  stations: StationReading[];
  nowMs: number;
  nowHourOverride?: number;
  hourlyForecastByPin: {
    A: number[];
    B: number[];
  };
  historicalBaselineByPin: {
    A: number[];
    B: number[];
  };
  usedCachedStations: boolean;
}

/**
 * Deterministic Two-Pin Demo bundle:
 * Pin A sits 200 m from a live 220 AQI station (5m ago).
 * Pin B sits 8.0 km away from a stale 140 AQI station (4 hr ago), while citywide monitors rose +35%.
 */
export function createTwoPinDemoBundle(
  nowMs: number = Date.UTC(2026, 11, 20, 11, 30, 0) // 17:00 IST
): PinMapDataBundle {
  const fourHoursAgoMs = nowMs - 4 * 3_600_000;
  const pinA = { lat: 28.6139, lng: 77.209 };
  const pinB = offsetCoords(pinA.lat, pinA.lng, 11.5, 225);

  const stations: StationReading[] = [
    {
      id: 'demo-st-a',
      name: 'Central Monitoring Station',
      location: offsetCoords(pinA.lat, pinA.lng, 0.2, 45),
      aqi: 220,
      pm25: 96,
      sourceLabel: 'Live Reference Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 5 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 220 / 1.35 }],
    },
    {
      id: 'demo-st-b',
      name: 'Outskirts Monitor (Delayed)',
      location: offsetCoords(pinB.lat, pinB.lng, 8.0, 215),
      aqi: 140,
      pm25: 72,
      sourceLabel: 'Distant Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 4 * 3_600_000,
    },
    {
      id: 'demo-st-city-east',
      name: 'East Ridge Reference Monitor',
      location: offsetCoords(pinA.lat, pinA.lng, 16.5, 90),
      aqi: 195,
      pm25: 88,
      sourceLabel: 'Live Network Monitor',
      dataKind: 'demo_sensor',
      timestampMs: nowMs - 18 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 195 / 1.35 }],
    },
  ];

  const refHour = 17;
  const diurnalHourly = WINTER_DIURNAL_CURVE.map((mult) =>
    Math.round(220 * (mult / WINTER_DIURNAL_CURVE[refHour]))
  );
  const previousDayHourly = diurnalHourly.map((v) => Math.round(v / 1.35));

  return {
    mode: 'demo',
    pinA,
    pinB,
    stations,
    nowMs,
    nowHourOverride: refHour,
    hourlyForecastByPin: {
      A: diurnalHourly,
      B: diurnalHourly,
    },
    historicalBaselineByPin: {
      A: previousDayHourly,
      B: previousDayHourly,
    },
    usedCachedStations: false,
  };
}

/**
 * Fetches live station candidates and hourly forecasts around two arbitrary map pins.
 * Uses any physical CPCB / WAQI monitors within 15 km plus real Open-Meteo spatial stations.
 */
export async function fetchTwoPinLiveData(params: {
  pinA: { lat: number; lng: number };
  pinB: { lat: number; lng: number };
  cpcbStations?: CpcbStationReading[];
  waqiToken?: string;
}): Promise<PinMapDataBundle> {
  const nowMs = Date.now();
  const { pinA, pinB } = params;
  const cacheKey = `twopin_${pinA.lat.toFixed(1)}_${pinA.lng.toFixed(1)}_${pinB.lat.toFixed(1)}_${pinB.lng.toFixed(1)}`;

  // Sample 4 real regional anchor coordinates so pins can be dragged inside and outside 4 km rings
  const anchors = [
    { id: 'grid-a-near', name: 'Local Sector Monitor', ...offsetCoords(pinA.lat, pinA.lng, 0.35, 35) },
    { id: 'grid-mid-north', name: 'North District Station', ...offsetCoords(pinA.lat, pinA.lng, 4.6, 330) },
    { id: 'grid-b-side', name: 'Side Basin Station', ...offsetCoords(pinB.lat, pinB.lng, 2.2, 120) },
    { id: 'grid-outer-east', name: 'Outer Ring Monitor', ...offsetCoords(pinA.lat, pinA.lng, 8.8, 85) },
  ];

  const latCsv = [pinA.lat, pinB.lat, ...anchors.map((a) => a.lat)].map((v) => v.toFixed(4)).join(',');
  const lonCsv = [pinA.lng, pinB.lng, ...anchors.map((a) => a.lng)].map((v) => v.toFixed(4)).join(',');

  let stations: StationReading[] = [];
  let forecastA = WINTER_DIURNAL_CURVE.map((m) => Math.round(90 * m));
  let forecastB = forecastA;
  let historyA = [...forecastA];
  let historyB = [...forecastB];
  let usedCachedStations = false;

  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latCsv}&longitude=${lonCsv}&current=pm2_5&hourly=pm2_5&past_days=1&forecast_days=2&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const raw = (await res.json()) as unknown;
    const rows = Array.isArray(raw) ? raw : [raw];

    const extractHourlySplit = (row: unknown): { forecast: number[]; history: number[] } => {
      const r = row as {
        hourly?: { time?: string[]; pm2_5?: Array<number | null> };
        utc_offset_seconds?: number;
      };
      const offsetMs = (r.utc_offset_seconds ?? 0) * 1000;
      const forecast = new Array<number>(24).fill(0);
      const history = new Array<number>(24).fill(0);
      const seenForecast = new Array<number>(24).fill(0);
      const seenHistory = new Array<number>(24).fill(0);
      const times = r?.hourly?.time ?? [];
      const pms = r?.hourly?.pm2_5 ?? [];

      for (let i = 0; i < times.length; i++) {
        const v = pms[i];
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const hr = Number(times[i].slice(11, 13));
        if (!Number.isInteger(hr) || hr < 0 || hr > 23) continue;
        const aqiVal = pm25ToIndiaAQI(v);
        const tsMs = parseOpenMeteoTime(times[i], offsetMs);

        if (Number.isFinite(tsMs) && tsMs <= nowMs - 6 * 3_600_000) {
          if (seenHistory[hr] === 0) {
            history[hr] = aqiVal;
            seenHistory[hr] = 1;
          }
        } else if (seenForecast[hr] === 0) {
          forecast[hr] = aqiVal;
          seenForecast[hr] = 1;
        }
      }

      for (let h = 0; h < 24; h++) {
        const fallbackVal = pm25ToIndiaAQI(60 * WINTER_DIURNAL_CURVE[h]);
        if (seenForecast[h] === 0) forecast[h] = seenHistory[h] ? history[h] : fallbackVal;
        if (seenHistory[h] === 0) history[h] = seenForecast[h] ? forecast[h] : fallbackVal;
      }

      return { forecast, history };
    };

    if (rows[0]) {
      const splitA = extractHourlySplit(rows[0]);
      forecastA = splitA.forecast;
      historyA = splitA.history;
    }
    if (rows[1]) {
      const splitB = extractHourlySplit(rows[1]);
      forecastB = splitB.forecast;
      historyB = splitB.history;
    }

    for (let i = 0; i < anchors.length; i++) {
      const r = rows[i + 2] as {
        current?: { time?: string; pm2_5?: number | null };
        hourly?: { time?: string[]; pm2_5?: Array<number | null> };
        utc_offset_seconds?: number;
      };
      const pmNow = r?.current?.pm2_5;
      if (typeof pmNow !== 'number' || !Number.isFinite(pmNow)) continue;

      const offsetMs = (r.utc_offset_seconds ?? 0) * 1000;
      const hist: Array<{ timestampMs: number; aqi: number }> = [];
      const rTimes = r.hourly?.time ?? [];
      const rPms = r.hourly?.pm2_5 ?? [];
      for (let j = 0; j < rTimes.length; j++) {
        const pv = rPms[j];
        if (typeof pv !== 'number' || !Number.isFinite(pv)) continue;
        const parsedMs = parseOpenMeteoTime(rTimes[j], offsetMs);
        if (Number.isFinite(parsedMs) && parsedMs <= nowMs) {
          hist.push({ timestampMs: parsedMs, aqi: pm25ToIndiaAQI(pv) });
        }
      }

      const curMs = r.current?.time
        ? Math.min(parseOpenMeteoTime(r.current.time, offsetMs), nowMs)
        : nowMs - 15 * 60_000;

      stations.push({
        id: anchors[i].id,
        name: anchors[i].name,
        location: { lat: anchors[i].lat, lng: anchors[i].lng },
        aqi: pm25ToIndiaAQI(pmNow),
        pm25: Number(pmNow.toFixed(1)),
        sourceLabel: 'Open-Meteo Live Reading',
        dataKind: 'model_grid',
        timestampMs: Number.isFinite(curMs) ? curMs : nowMs - 15 * 60_000,
        history: hist,
      });
    }
  } catch {
    const cached = loadStationCache(cacheKey);
    if (cached && cached.length > 0) {
      stations = cached;
      usedCachedStations = true;
    }
  }

  // Merge any available physical CPCB or WAQI stations near Pin A or Pin B
  const realPhysical: StationReading[] = [];
  if (params.cpcbStations?.length) {
    realPhysical.push(
      ...mapCpcbForTarget(params.cpcbStations, { name: 'Pin A', lat: pinA.lat, lon: pinA.lng }),
      ...mapCpcbForTarget(params.cpcbStations, { name: 'Pin B', lat: pinB.lat, lon: pinB.lng })
    );
  }
  if (params.waqiToken?.trim()) {
    const [w1, w2] = await Promise.all([
      fetchOptionalWaqiNearby(pinA.lat, pinA.lng, params.waqiToken.trim()).catch(() => []),
      fetchOptionalWaqiNearby(pinB.lat, pinB.lng, params.waqiToken.trim()).catch(() => []),
    ]);
    realPhysical.push(...w1, ...w2);
  }

  const dedupedPhysical = Array.from(new Map(realPhysical.map((s) => [s.id, s])).values());
  const finalStations = dedupedPhysical.length >= 2 ? dedupedPhysical : [...dedupedPhysical, ...stations];

  if (finalStations.length > 0 && !usedCachedStations) {
    saveStationCache(cacheKey, finalStations);
  }

  return {
    mode: 'live',
    pinA,
    pinB,
    stations: finalStations,
    nowMs,
    hourlyForecastByPin: {
      A: forecastA,
      B: forecastB,
    },
    historicalBaselineByPin: {
      A: historyA,
      B: historyB,
    },
    usedCachedStations,
  };
}

export interface AddressSuggestion {
  id: string;
  shortName: string;
  displayAddress: string;
  lat: number;
  lng: number;
}

/**
 * Resolves a free-form street address, campus/landmark, neighborhood, or city name
 * by combining app city/alias search with OpenStreetMap Nominatim geocoding.
 */
export async function searchAddressOrPlace(query: string): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  // Allow direct "lat, lng" coordinate input as well
  const coordMatch = trimmed.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lng = Number(coordMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return [
        {
          id: `coord-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          shortName: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          displayAddress: `Custom coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
          lat,
          lng,
        },
      ];
    }
  }

  const controller = new AbortController();
  const timer = typeof window !== 'undefined' ? window.setTimeout(() => controller.abort(), 4000) : null;

  const nominatimPromise = fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(trimmed)}`,
    {
      signal: controller.signal,
      headers: { 'Accept-Language': 'en' },
    }
  )
    .then(async (res) => (res.ok ? ((await res.json()) as unknown[]) : []))
    .catch(() => [] as unknown[]);

  const citiesPromise = searchCities(trimmed, undefined, 'ALL').catch(() => [] as LocationPoint[]);

  const [nomRes, cityRes] = await Promise.all([nominatimPromise, citiesPromise]);
  if (timer) window.clearTimeout(timer);

  const combined: AddressSuggestion[] = [];

  for (const raw of nomRes) {
    const item = raw as {
      place_id?: number | string;
      lat?: string;
      lon?: string;
      name?: string;
      display_name?: string;
      address?: {
        road?: string;
        suburb?: string;
        neighbourhood?: string;
        city?: string;
        town?: string;
        village?: string;
        state_district?: string;
        state?: string;
      };
    };
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const addr = item.address ?? {};
    const primary =
      item.name ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.road ||
      addr.town ||
      addr.city ||
      addr.village ||
      trimmed;
    const area = [addr.suburb, addr.city || addr.town || addr.village, addr.state]
      .filter((p) => p && p !== primary)
      .slice(0, 2)
      .join(', ');
    const shortName = area ? `${primary}, ${area}` : primary;

    combined.push({
      id: `nom-${item.place_id ?? `${lat.toFixed(4)}-${lng.toFixed(4)}`}`,
      shortName,
      displayAddress: item.display_name || shortName,
      lat,
      lng,
    });
  }

  for (const city of cityRes) {
    const parts = [city.name, city.admin1, city.country].filter(Boolean);
    const existsNearby = combined.some(
      (c) => haversineKm({ lat: c.lat, lng: c.lng }, { lat: city.lat, lng: city.lon }) < 0.8
    );
    if (!existsNearby) {
      combined.push({
        id: `city-${city.lat.toFixed(4)}-${city.lon.toFixed(4)}-${city.name}`,
        shortName: city.admin1 ? `${city.name}, ${city.admin1}` : city.name,
        displayAddress: parts.join(', '),
        lat: city.lat,
        lng: city.lon,
      });
    }
  }

  return combined.slice(0, 6);
}

const COMPARISON_INTENT_RE =
  /(?:\bcompare\b|\bcomparison\b|\bbetween\b|\bvs\.?\b|\bversus\b|\blocation\s*[ab]\b|\bpin\s*[ab]\b|\btwo\s*locations?\b|\bboth\s*(?:locations?|places|pins)\b|\bwhich\s*(?:is|has|place|location|spot|ground)\b|तुलना|दोनों|में\s*से\s*(?:कहाँ|कौन)|लोकेशन\s*[ab])/i;

function parseTimeWindowFromQuestion(
  question: string
): { startHour: number; endHour: number } | null {
  const m = question.match(
    /(\d{1,2})(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?|am|pm|बजे)?\s*(?:to|till|until|and|-|–|से)\s*(\d{1,2})(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?|am|pm|बजे)?/i
  );
  if (!m) return null;

  const startRaw = Number(m[1]);
  const endRaw = Number(m[3]);
  if (!Number.isFinite(startRaw) || !Number.isFinite(endRaw)) return null;

  const startMeridiem = (m[2] || '').replace(/\./g, '').toLowerCase();
  const endMeridiem = (m[4] || '').replace(/\./g, '').toLowerCase();

  const to24 = (h: number, mer: string): number => {
    if (h > 23 || h < 0) return -1;
    if (mer === 'pm') return h === 12 ? 12 : h + 12;
    if (mer === 'am') return h === 12 ? 0 : h;
    return h;
  };

  // Inherit AM/PM if only endHour specifies it (e.g. "12 to 4 pm" -> 12 PM to 4 PM)
  const inferredStartMer = startMeridiem || (endMeridiem && startRaw <= endRaw ? endMeridiem : '');
  const s = to24(startRaw, inferredStartMer);
  let e = to24(endRaw, endMeridiem || startMeridiem);

  // Handle "12 to 2 pm" where endMer is pm -> s=12, e=14; or "10 am to 2 pm" -> s=10, e=14
  if (s >= 0 && e >= 0 && e <= s && e < 12 && !endMeridiem) {
    e += 12;
  }
  if (s < 0 || s > 23 || e <= s || e > 24) return null;
  return { startHour: s, endHour: e };
}

function cleanExtractedPlace(raw: string): string {
  return raw
    .replace(/\b(from|between|during|at|for|in|around|right\s*now|today|tonight|tomorrow|air\s*quality|aqi|pm2\.?5|weather|which|is|cleaner|better|safer|more\s*reliable)\b.*$/i, '')
    .replace(/^(the\s+|air\s+quality\s+(?:of|in|at)\s+)/i, '')
    .replace(/[?.!,;:]+$/g, '')
    .trim();
}

function isGenericPinLabel(name: string): boolean {
  return /^(location\s*[ab12]|pin\s*[ab12]|both\s*locations?|two\s*locations?|place\s*[ab12]|ground\s*[ab12]|here|there|them)$/i.test(
    name.trim()
  );
}

function extractTwoPlacesFromQuestion(question: string): [string, string] | null {
  const cleaned = question.replace(/^(?:hi|hello|hey|please|can\s+you|could\s+you)\s+/i, '').trim();

  const patterns = [
    /between\s+(.+?)\s+(?:and|&|vs\.?|versus)\s+(.+)/i,
    /compare\s+(.+?)\s+(?:and|with|to|&|vs\.?|versus)\s+(.+)/i,
    /(.+?)\s+(?:vs\.?|versus)\s+(.+)/i,
    /(.+?)\s+(?:और|तथा|बनाम)\s+(.+?)(?:\s+में\s+से|\s+के\s+बीच|\s*$)/i,
  ];

  for (const re of patterns) {
    const m = cleaned.match(re);
    if (!m) continue;
    const p1 = cleanExtractedPlace(m[1]);
    const p2 = cleanExtractedPlace(m[2]);
    if (p1.length >= 2 && p2.length >= 2 && !isGenericPinLabel(p1) && !isGenericPinLabel(p2)) {
      return [p1, p2];
    }
  }
  return null;
}

function formatHour12Simple(h24: number): string {
  const h = ((h24 % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

/**
 * Resolves live spatio-temporal comparison context when an Ask AI question asks
 * to compare either the active Pin A & Pin B OR two places named directly in chat.
 */
export async function resolveComparisonForAssistantQuestion(
  question: string,
  currentSnapshot: TwoPinComparisonSnapshot | null
): Promise<TwoPinComparisonSnapshot | null> {
  if (!COMPARISON_INTENT_RE.test(question)) {
    return currentSnapshot;
  }

  const slotOverride = parseTimeWindowFromQuestion(question);
  const explicitPlaces = extractTwoPlacesFromQuestion(question);

  let pinACoords: { lat: number; lng: number } | null = null;
  let pinBCoords: { lat: number; lng: number } | null = null;
  let nameA = currentSnapshot?.pinA.name || 'Location A';
  let nameB = currentSnapshot?.pinB.name || 'Location B';

  if (explicitPlaces) {
    const [hitsA, hitsB] = await Promise.all([
      searchAddressOrPlace(explicitPlaces[0]),
      searchAddressOrPlace(explicitPlaces[1]),
    ]);
    if (hitsA[0] && hitsB[0]) {
      pinACoords = { lat: hitsA[0].lat, lng: hitsA[0].lng };
      pinBCoords = { lat: hitsB[0].lat, lng: hitsB[0].lng };
      nameA = hitsA[0].shortName;
      nameB = hitsB[0].shortName;
    }
  } else if (currentSnapshot?.internalCoords) {
    if (!slotOverride) {
      return currentSnapshot;
    }
    pinACoords = {
      lat: currentSnapshot.internalCoords.aLat,
      lng: currentSnapshot.internalCoords.aLng,
    };
    pinBCoords = {
      lat: currentSnapshot.internalCoords.bLat,
      lng: currentSnapshot.internalCoords.bLng,
    };
  }

  if (!pinACoords || !pinBCoords) {
    return currentSnapshot;
  }

  try {
    const bundle = await fetchTwoPinLiveData({ pinA: pinACoords, pinB: pinBCoords });
    const targets: TargetLocation[] = [
      { id: 'pin-a', name: nameA, location: pinACoords, hasNightLighting: true },
      { id: 'pin-b', name: nameB, location: pinBCoords, hasNightLighting: true },
    ];
    const rankedNow = rankLocations(targets, bundle.stations, bundle.nowMs, {
      zScore: MODEL_CONFIG.Z_SCORE,
      enforceHardGate: true,
    });
    const evalA = rankedNow.find((e) => e.target.id === 'pin-a');
    const evalB = rankedNow.find((e) => e.target.id === 'pin-b');
    if (!evalA || !evalB) return currentSnapshot;

    const useSlot = Boolean(slotOverride);
    const rankedSlot = slotOverride
      ? rankLocationsForTimeSlot(
          targets,
          bundle.stations,
          slotOverride.startHour,
          slotOverride.endHour,
          bundle.nowMs,
          { 'pin-a': bundle.hourlyForecastByPin.A, 'pin-b': bundle.hourlyForecastByPin.B },
          { 'pin-a': bundle.historicalBaselineByPin.A, 'pin-b': bundle.historicalBaselineByPin.B },
          { zScore: MODEL_CONFIG.Z_SCORE, enforceHardGate: true }
        )
      : [];
    const slotA = rankedSlot.find((s) => s.evaluation.target.id === 'pin-a');
    const slotB = rankedSlot.find((s) => s.evaluation.target.id === 'pin-b');

    const winnerObj = useSlot ? rankedSlot[0]?.evaluation : rankedNow[0];
    const winnerId =
      winnerObj?.target.id === 'pin-a' || winnerObj?.target.id === 'pin-b'
        ? winnerObj.target.id
        : null;
    const windowLabel = slotOverride
      ? `${formatHour12Simple(slotOverride.startHour)} – ${formatHour12Simple(slotOverride.endHour)}`
      : 'Right Now';

    const winnerName = winnerId === 'pin-a' ? nameA : nameB;
    const loserName = winnerId === 'pin-a' ? nameB : nameA;
    const winnerScore = useSlot
      ? rankedSlot[0]?.projectedAverageAqi
      : rankedNow[0]?.estimatedAqi;
    const loserScore = useSlot
      ? rankedSlot[1]?.projectedAverageAqi
      : rankedNow[1]?.estimatedAqi;

    const verdictHeadline =
      Number.isFinite(winnerScore) && Number.isFinite(loserScore)
        ? `${winnerName} is cleaner and more reliable for ${windowLabel} (~${winnerScore} AQI vs ~${loserScore} AQI in ${loserName}).`
        : `${nameA} and ${nameB} comparison updated for ${windowLabel}.`;

    return {
      pinA: {
        name: nameA,
        estimatedAqi: evalA.estimatedAqi,
        rangeLow: evalA.rangeLow,
        rangeHigh: evalA.rangeHigh,
        nearestDistanceKm: evalA.nearestDistanceKm,
        nearestAgeHours: evalA.nearestAgeHours,
        confidencePct: evalA.confidencePct,
        tier: evalA.tier,
        projectedAvgAqi: slotA?.projectedAverageAqi,
        projectedPeakAqi: slotA?.projectedPeakAqi,
        historicalAvgAqi: slotA?.historicalAverageAqi,
      },
      pinB: {
        name: nameB,
        estimatedAqi: evalB.estimatedAqi,
        rangeLow: evalB.rangeLow,
        rangeHigh: evalB.rangeHigh,
        nearestDistanceKm: evalB.nearestDistanceKm,
        nearestAgeHours: evalB.nearestAgeHours,
        confidencePct: evalB.confidencePct,
        tier: evalB.tier,
        projectedAvgAqi: slotB?.projectedAverageAqi,
        projectedPeakAqi: slotB?.projectedPeakAqi,
        historicalAvgAqi: slotB?.historicalAverageAqi,
      },
      timeMode: useSlot ? 'slot' : 'now',
      windowLabel,
      winnerId,
      verdictHeadline,
      internalCoords: {
        aLat: pinACoords.lat,
        aLng: pinACoords.lng,
        bLat: pinBCoords.lat,
        bLng: pinBCoords.lng,
      },
    };
  } catch {
    return currentSnapshot;
  }
}
