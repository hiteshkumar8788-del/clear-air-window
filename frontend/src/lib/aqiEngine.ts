// Spatio-Temporal Winter Smog Risk & Uncertainty-Aware Location Comparison Engine

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface TargetLocation {
  id: string;
  name: string;
  location: Coordinates;
  /** Optional constraint: set false to restrict outdoor slots to daylight (06:00-18:00). */
  hasNightLighting?: boolean;
}

export interface StationReading {
  id: string;
  name: string;
  location: Coordinates;
  aqi: number; // Normalized to India NAQI (or use pm25ToIndiaAQI below)
  pm25?: number;
  sourceLabel?: string;
  dataKind?: 'station' | 'model_grid' | 'demo_sensor';
  timestampMs: number;
  /** Optional historical readings for regional drift calculation: { timestampMs, aqi } */
  history?: Array<{ timestampMs: number; aqi: number }>;
}

export type ReliabilityTier = 'VERIFIED' | 'ESTIMATED' | 'UNVERIFIED';

export interface StationContribution {
  stationId: string;
  stationName: string;
  sourceLabel: string;
  dataKind: 'station' | 'model_grid' | 'demo_sensor';
  distanceKm: number;
  ageHours: number;
  timestampMs: number;
  rawAqi: number;
  rawPm25?: number;
  adjustedAqi: number;
  driftRatio: number;
  driftSource: 'NONE' | 'LIVE_NETWORK' | 'DIURNAL_PRIOR';
  weightPct: number;
}

export interface LocationEvaluation {
  target: TargetLocation;
  rawNearestAqi: number;
  nearestStationName: string;
  nearestLastReportedMs: number;
  nearestDistanceKm: number;
  nearestAgeHours: number;
  driftFactorApplied: number;
  driftSource: 'NONE' | 'LIVE_NETWORK' | 'DIURNAL_PRIOR';
  estimatedAqi: number;
  uncertaintyMargin: number; // ± zScore * sigma
  sigmaAqi: number;
  rangeLow: number;
  rangeHigh: number;
  riskScore: number; // Primary ranking metric (Upper Confidence Bound)
  confidencePct: number; // 0 to 100
  tier: ReliabilityTier;
  stationsUsed: number;
  disagreementPenaltyAqi: number;
  advisory: string;
  stationContributions: StationContribution[];
}

export interface ClearWindowSlot {
  startHour: number; // 0..23
  endHour: number;
  label: string;
  projectedAqi: number;
  projectedRiskScore: number;
  slotSigmaAqi: number;
  confidencePct: number;
  playable: boolean;
  reason: string;
}

export interface HourlySlotBreakdown {
  hour: number;
  label: string;
  projectedAqi: number;
  historicalAqi?: number;
  rangeLow: number;
  rangeHigh: number;
}

export interface CustomTimeSlotEvaluation {
  evaluation: LocationEvaluation;
  startHour: number;
  endHour: number;
  durationHours: number;
  windowLabel: string;
  projectedAverageAqi: number;
  projectedPeakAqi: number;
  historicalAverageAqi?: number;
  rangeLow: number;
  rangeHigh: number;
  slotSigmaAqi: number;
  slotRiskScore: number;
  slotConfidencePct: number;
  hourlyBreakdown: HourlySlotBreakdown[];
  dataBasis: 'FORECAST_AND_STATIONS' | 'HISTORICAL_DIURNAL_AND_STATIONS' | 'UNAVAILABLE';
  summary: string;
}

export interface JointLocationWindowRecommendation {
  evaluation: LocationEvaluation;
  bestSlot: ClearWindowSlot;
  allSlots: ClearWindowSlot[];
  jointRiskScore: number;
}

export interface BestLocationAndWindowResult {
  optimal: JointLocationWindowRecommendation | null;
  ranked: JointLocationWindowRecommendation[];
}

export interface EvaluationOptions {
  zScore?: number;
  enforceHardGate?: boolean;
  nowHourOverride?: number;
}

export const MODEL_CONFIG = {
  L_S_KM: 4.0,
  TAU_HR: 2.0,
  SIGMA_SENSOR: 8.0,
  SIGMA_S_MAX: 45.0,
  SIGMA_T_MAX: 70.0,
  Z_SCORE: 1.28, // 90% one-sided safety ceiling
  EPSILON_KM: 0.25,
  MAX_SEARCH_RADIUS_KM: 15.0,
  MAX_AGE_HOURS: 12.0,
  MIN_DRIFT_RATIO: 0.4,
  MAX_DRIFT_RATIO: 2.5,
  STALE_GATE_HOURS: 3.0,
  DIST_GATE_KM: 5.0,
};

/**
 * Empirical North/Central Indian winter diurnal PM2.5 multiplier (24-hour clock).
 * 1.00 = afternoon boundary-layer trough (14:00 - 16:00 IST).
 */
export const WINTER_DIURNAL_CURVE: number[] = [
  1.60, 1.55, 1.50, 1.48, 1.48, 1.52, // 00:00 - 05:00
  1.60, 1.68, 1.65, 1.48, 1.30, 1.15, // 06:00 - 11:00 (morning rush + inversion)
  1.08, 1.05, 1.00, 1.00, 1.08, 1.35, // 12:00 - 17:00 (afternoon clear window)
  1.58, 1.72, 1.78, 1.75, 1.68, 1.64, // 18:00 - 23:00 (evening PBL collapse)
];

/** Converts raw PM2.5 (µg/m³) into India CPCB National AQI (0–500). */
export function pm25ToIndiaAQI(pm25: number): number {
  const c = Math.max(0, pm25);
  const bp: Array<[number, number, number, number]> = [
    [0, 30, 0, 50],
    [30, 60, 50, 100],
    [60, 90, 100, 200],
    [90, 120, 200, 300],
    [120, 250, 300, 400],
    [250, 380, 400, 500],
  ];
  for (const [cLow, cHigh, iLow, iHigh] of bp) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

export function haversineKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes regional drift ratio between a stale reading's timestamp and now.
 * Uses live network median first; falls back to empirical winter diurnal curve.
 */
export function computeRegionalDrift(
  staleTimestampMs: number,
  nowMs: number,
  allStations: StationReading[],
  nowHourOverride?: number
): { ratio: number; source: 'NONE' | 'LIVE_NETWORK' | 'DIURNAL_PRIOR' } {
  const ageHours = Math.max(0, (nowMs - staleTimestampMs) / 3_600_000);
  if (ageHours <= 0.5) return { ratio: 1.0, source: 'NONE' };

  const currentVals: number[] = [];
  const pastVals: number[] = [];

  for (const s of allStations) {
    const sAgeHr = (nowMs - s.timestampMs) / 3_600_000;
    if (sAgeHr > 1.0 || !s.history?.length) continue;

    const match = s.history.find(
      (h) => Math.abs(h.timestampMs - staleTimestampMs) <= 35 * 60_000
    );
    if (match && match.aqi > 0) {
      currentVals.push(s.aqi);
      pastVals.push(match.aqi);
    }
  }

  if (currentVals.length >= 2) {
    const rawRatio = median(currentVals) / median(pastVals);
    return {
      ratio: clamp(rawRatio, MODEL_CONFIG.MIN_DRIFT_RATIO, MODEL_CONFIG.MAX_DRIFT_RATIO),
      source: 'LIVE_NETWORK',
    };
  }

  const nowHour = nowHourOverride ?? new Date(nowMs).getHours();
  const ageWholeHours = Math.round(ageHours);
  const pastHour =
    nowHourOverride !== undefined
      ? ((nowHourOverride - ageWholeHours) % 24 + 24) % 24
      : new Date(staleTimestampMs).getHours();
  const diurnalRatio = WINTER_DIURNAL_CURVE[nowHour] / WINTER_DIURNAL_CURVE[pastHour];

  return {
    ratio: clamp(diurnalRatio, MODEL_CONFIG.MIN_DRIFT_RATIO, MODEL_CONFIG.MAX_DRIFT_RATIO),
    source: 'DIURNAL_PRIOR',
  };
}

export function evaluateLocation(
  target: TargetLocation,
  allStations: StationReading[],
  nowMs: number = Date.now(),
  options: EvaluationOptions = {}
): LocationEvaluation {
  const zScore = options.zScore ?? MODEL_CONFIG.Z_SCORE;

  const candidates = allStations
    .map((station) => {
      const distanceKm = haversineKm(target.location, station.location);
      const ageHours = Math.max(0, (nowMs - station.timestampMs) / 3_600_000);
      return { station, distanceKm, ageHours };
    })
    .filter(
      (c) =>
        c.distanceKm <= MODEL_CONFIG.MAX_SEARCH_RADIUS_KM &&
        c.ageHours <= MODEL_CONFIG.MAX_AGE_HOURS
    );

  if (candidates.length === 0) {
    return {
      target,
      rawNearestAqi: NaN,
      nearestStationName: 'No reporting station within 15 km',
      nearestLastReportedMs: 0,
      nearestDistanceKm: Infinity,
      nearestAgeHours: Infinity,
      driftFactorApplied: 1,
      driftSource: 'NONE',
      estimatedAqi: NaN,
      uncertaintyMargin: NaN,
      sigmaAqi: NaN,
      rangeLow: NaN,
      rangeHigh: NaN,
      riskScore: Infinity,
      confidencePct: 0,
      tier: 'UNVERIFIED',
      stationsUsed: 0,
      disagreementPenaltyAqi: 0,
      advisory: 'No air-quality stations reporting within 15 km.',
      stationContributions: [],
    };
  }

  const enriched = candidates.map(({ station, distanceKm, ageHours }) => {
    const { ratio, source } = computeRegionalDrift(
      station.timestampMs,
      nowMs,
      allStations,
      options.nowHourOverride
    );
    const adjustedAqi = station.aqi * ratio;

    const spatialDecay = Math.exp(-distanceKm / MODEL_CONFIG.L_S_KM);
    const temporalDecay = Math.exp(-ageHours / MODEL_CONFIG.TAU_HR);

    const weight =
      (1 / Math.pow(distanceKm + MODEL_CONFIG.EPSILON_KM, 2)) * temporalDecay;

    const variance =
      Math.pow(MODEL_CONFIG.SIGMA_SENSOR, 2) +
      Math.pow(MODEL_CONFIG.SIGMA_S_MAX, 2) * (1 - spatialDecay) +
      Math.pow(MODEL_CONFIG.SIGMA_T_MAX, 2) * (1 - temporalDecay);

    const confidence = spatialDecay * temporalDecay;

    return {
      station,
      distanceKm,
      ageHours,
      ratio,
      source,
      adjustedAqi,
      weight,
      variance,
      confidence,
    };
  });

  const totalWeight = enriched.reduce((sum, e) => sum + e.weight, 0);
  const dominant = [...enriched].sort((a, b) => b.weight - a.weight)[0];

  const estimatedAqi = enriched.reduce(
    (sum, e) => sum + (e.weight / totalWeight) * e.adjustedAqi,
    0
  );
  const confidence = enriched.reduce(
    (sum, e) => sum + (e.weight / totalWeight) * e.confidence,
    0
  );

  const baseVariance = enriched.reduce(
    (sum, e) => sum + (e.weight / totalWeight) * e.variance,
    0
  );
  const disagreementVariance = enriched.reduce(
    (sum, e) =>
      sum + (e.weight / totalWeight) * Math.pow(e.adjustedAqi - estimatedAqi, 2),
    0
  );

  const totalSigma = Math.sqrt(baseVariance + disagreementVariance);
  const margin = zScore * totalSigma;
  const riskScore = estimatedAqi + margin;

  let tier: ReliabilityTier = 'UNVERIFIED';
  if (
    dominant.distanceKm <= MODEL_CONFIG.L_S_KM &&
    dominant.ageHours <= 1.5 &&
    confidence >= 0.55
  ) {
    tier = 'VERIFIED';
  } else if (
    dominant.distanceKm <= MODEL_CONFIG.DIST_GATE_KM &&
    dominant.ageHours <= MODEL_CONFIG.STALE_GATE_HOURS &&
    confidence >= 0.25
  ) {
    tier = 'ESTIMATED';
  }

  let advisory = 'Fresh nearby station reading. Safe to rely on this estimate.';
  if (tier === 'UNVERIFIED') {
    advisory = `Nearest station is ${dominant.ageHours.toFixed(1)} hr old and ${dominant.distanceKm.toFixed(1)} km away. Wide uncertainty range reflects spatial and staleness risk.`;
  } else if (Math.sqrt(disagreementVariance) >= 20) {
    advisory = `Nearby sensors disagree by ±${Math.round(Math.sqrt(disagreementVariance))} AQI (likely local traffic or smoke pocket). Safety margin widened.`;
  } else if (dominant.source !== 'NONE') {
    advisory = `Adjusted by ${Math.round((dominant.ratio - 1) * 100)}% for citywide smog change since the station last reported.`;
  }

  const stationContributions: StationContribution[] = [...enriched]
    .sort((a, b) => b.weight - a.weight)
    .map((e) => ({
      stationId: e.station.id,
      stationName: e.station.name,
      sourceLabel: e.station.sourceLabel || 'Monitoring Station',
      dataKind: e.station.dataKind || 'station',
      distanceKm: Number(e.distanceKm.toFixed(2)),
      ageHours: Number(e.ageHours.toFixed(2)),
      timestampMs: e.station.timestampMs,
      rawAqi: Math.round(e.station.aqi),
      rawPm25: e.station.pm25,
      adjustedAqi: Math.round(e.adjustedAqi),
      driftRatio: Number(e.ratio.toFixed(2)),
      driftSource: e.source,
      weightPct: Math.round((e.weight / totalWeight) * 100),
    }));

  return {
    target,
    rawNearestAqi: Math.round(dominant.station.aqi),
    nearestStationName: dominant.station.name,
    nearestLastReportedMs: dominant.station.timestampMs,
    nearestDistanceKm: Number(dominant.distanceKm.toFixed(2)),
    nearestAgeHours: Number(dominant.ageHours.toFixed(2)),
    driftFactorApplied: Number(dominant.ratio.toFixed(2)),
    driftSource: dominant.source,
    estimatedAqi: Math.round(estimatedAqi),
    uncertaintyMargin: Math.round(margin),
    sigmaAqi: Number(totalSigma.toFixed(1)),
    rangeLow: Math.max(0, Math.round(estimatedAqi - margin)),
    rangeHigh: Math.round(riskScore),
    riskScore: Math.round(riskScore),
    confidencePct: Math.round(confidence * 100),
    tier,
    stationsUsed: enriched.length,
    disagreementPenaltyAqi: Math.round(Math.sqrt(disagreementVariance)),
    advisory,
    stationContributions,
  };
}

/**
 * Ranks locations by RiskScore while enforcing the Hard Gate:
 * An UNVERIFIED location cannot outrank a VERIFIED location unless the
 * VERIFIED location's RiskScore exceeds 300 (Very Poor / Severe).
 */
export function rankLocations(
  targets: TargetLocation[],
  allStations: StationReading[],
  nowMs: number = Date.now(),
  options: EvaluationOptions = {}
): LocationEvaluation[] {
  const enforceHardGate = options.enforceHardGate ?? true;
  const sorted = targets
    .map((t) => evaluateLocation(t, allStations, nowMs, options))
    .sort((a, b) => a.riskScore - b.riskScore);

  if (!enforceHardGate) {
    return sorted;
  }

  // Deterministic Hard Gate: no UNVERIFIED location can outrank any VERIFIED location with RiskScore <= 300.
  let lastEligibleVerifiedIdx = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].tier === 'VERIFIED' && sorted[i].riskScore <= 300) {
      lastEligibleVerifiedIdx = i;
    }
  }
  if (lastEligibleVerifiedIdx <= 0) {
    return sorted;
  }

  const gatedBefore: LocationEvaluation[] = [];
  const rest: LocationEvaluation[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i < lastEligibleVerifiedIdx && sorted[i].tier === 'UNVERIFIED') {
      gatedBefore.push(sorted[i]);
    } else {
      rest.push(sorted[i]);
    }
  }

  if (gatedBefore.length === 0) return sorted;

  const insertAfter = rest.findIndex(
    (ev, idx) =>
      ev.tier === 'VERIFIED' &&
      ev.riskScore <= 300 &&
      !rest.slice(idx + 1).some((later) => later.tier === 'VERIFIED' && later.riskScore <= 300)
  );
  const out = [...rest];
  out.splice(insertAfter + 1, 0, ...gatedBefore);
  return out;
}

/** Shared hourly projection helper using forecast ratio first, then historical/diurnal curves. */
function projectHourAqi(
  estimatedNowAqi: number,
  targetHour: number,
  nowHour: number,
  hourlyForecastAqi?: number[],
  historicalHourlyAqi?: number[]
): { value: number; usedForecast: boolean } {
  const h = ((targetHour % 24) + 24) % 24;
  if (
    hourlyForecastAqi &&
    typeof hourlyForecastAqi[h] === 'number' &&
    hourlyForecastAqi[h] > 0 &&
    typeof hourlyForecastAqi[nowHour] === 'number' &&
    hourlyForecastAqi[nowHour] > 0
  ) {
    const ratio = clamp(
      hourlyForecastAqi[h] / hourlyForecastAqi[nowHour],
      MODEL_CONFIG.MIN_DRIFT_RATIO,
      MODEL_CONFIG.MAX_DRIFT_RATIO
    );
    return { value: estimatedNowAqi * ratio, usedForecast: true };
  }

  if (
    historicalHourlyAqi &&
    typeof historicalHourlyAqi[h] === 'number' &&
    historicalHourlyAqi[h] > 0 &&
    typeof historicalHourlyAqi[nowHour] === 'number' &&
    historicalHourlyAqi[nowHour] > 0
  ) {
    const ratio = clamp(
      historicalHourlyAqi[h] / historicalHourlyAqi[nowHour],
      MODEL_CONFIG.MIN_DRIFT_RATIO,
      MODEL_CONFIG.MAX_DRIFT_RATIO
    );
    return { value: estimatedNowAqi * ratio, usedForecast: false };
  }

  return {
    value: estimatedNowAqi * (WINTER_DIURNAL_CURVE[h] / WINTER_DIURNAL_CURVE[nowHour]),
    usedForecast: false,
  };
}

function formatClockHourLabel(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  const period = normalized >= 12 ? 'PM' : 'AM';
  const hour12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${hour12}:00 ${period}`;
}

/**
 * Scores 2-hour Clear Air Windows across the day for any location,
 * accounting for forecast trajectory + growing horizon uncertainty + optional daylight constraint.
 */
export function recommendClearWindows(
  evaluation: LocationEvaluation,
  nowMs: number = Date.now(),
  hourlyForecastAqi?: number[],
  options: { zScore?: number; nowHourOverride?: number } = {}
): ClearWindowSlot[] {
  if (!Number.isFinite(evaluation.estimatedAqi)) return [];

  const zScore = options.zScore ?? MODEL_CONFIG.Z_SCORE;
  const nowHour = options.nowHourOverride ?? new Date(nowMs).getHours();
  const baseSigma = Number.isFinite(evaluation.sigmaAqi)
    ? evaluation.sigmaAqi
    : evaluation.uncertaintyMargin / MODEL_CONFIG.Z_SCORE;
  const allowEvening = evaluation.target.hasNightLighting ?? true;
  const candidateStarts = [6, 8, 10, 12, 14, 16, 18];

  return candidateStarts
    .map((startHour) => {
      const endHour = startHour + 2;
      const hoursAhead =
        startHour >= nowHour ? startHour - nowHour : startHour + 24 - nowHour;
      const playable = (startHour >= 6 && endHour <= 18) || allowEvening;

      const h1 = projectHourAqi(evaluation.estimatedAqi, startHour, nowHour, hourlyForecastAqi);
      const h2 = projectHourAqi(evaluation.estimatedAqi, startHour + 1, nowHour, hourlyForecastAqi);
      const peakProjected = Math.max(h1.value, h2.value);
      const slotSigma = Math.sqrt(baseSigma * baseSigma + Math.pow(15 * Math.sqrt(hoursAhead), 2));
      const slotRisk = peakProjected + zScore * slotSigma;
      const slotConfidence = Math.max(
        10,
        Math.round(evaluation.confidencePct * Math.exp(-hoursAhead / 12))
      );

      let reason = 'Moderate winter boundary-layer dispersion.';
      if (!playable) reason = 'After sunset (restricted to daylight hours 06:00–18:00).';
      else if (startHour === 14) reason = 'Peak winter afternoon mixing (lowest smog window).';
      else if (startHour >= 18) reason = 'Post-sunset cooling traps surface pollution.';
      else if (startHour <= 8) reason = 'Morning temperature inversion keeps particles near ground level.';

      return {
        startHour,
        endHour,
        label: `${String(startHour).padStart(2, '0')}:00 – ${String(endHour).padStart(2, '0')}:00`,
        projectedAqi: Math.round(peakProjected),
        projectedRiskScore: Math.round(slotRisk),
        slotSigmaAqi: Number(slotSigma.toFixed(1)),
        confidencePct: slotConfidence,
        playable,
        reason,
      };
    })
    .sort((a, b) => {
      if (a.playable !== b.playable) return a.playable ? -1 : 1;
      return a.projectedRiskScore - b.projectedRiskScore;
    });
}

/**
 * Evaluates a user-selected custom window [startHour, endHour) such as 12:00 PM - 2:00 PM
 * or 12:00 PM - 4:00 PM using live/historical station data and hourly records.
 */
export function evaluateCustomTimeSlot(
  evaluation: LocationEvaluation,
  startHourRaw: number,
  endHourRaw: number,
  nowMs: number = Date.now(),
  hourlyForecastAqi?: number[],
  historicalHourlyAqi?: number[],
  options: { zScore?: number; nowHourOverride?: number } = {}
): CustomTimeSlotEvaluation {
  const startHour = Math.max(0, Math.min(23, Math.floor(startHourRaw)));
  const endHour = Math.max(startHour + 1, Math.min(24, Math.floor(endHourRaw)));
  const durationHours = endHour - startHour;
  const windowLabel = `${formatClockHourLabel(startHour)} – ${formatClockHourLabel(endHour)}`;

  if (!Number.isFinite(evaluation.estimatedAqi)) {
    return {
      evaluation,
      startHour,
      endHour,
      durationHours,
      windowLabel,
      projectedAverageAqi: NaN,
      projectedPeakAqi: NaN,
      rangeLow: NaN,
      rangeHigh: NaN,
      slotSigmaAqi: NaN,
      slotRiskScore: Infinity,
      slotConfidencePct: 0,
      hourlyBreakdown: [],
      dataBasis: 'UNAVAILABLE',
      summary: 'No nearby monitoring stations within 15 km for this time slot.',
    };
  }

  const zScore = options.zScore ?? MODEL_CONFIG.Z_SCORE;
  const nowHour = options.nowHourOverride ?? new Date(nowMs).getHours();
  const baseSigma = Number.isFinite(evaluation.sigmaAqi)
    ? evaluation.sigmaAqi
    : evaluation.uncertaintyMargin / MODEL_CONFIG.Z_SCORE;

  const leadHours = startHour >= nowHour ? startHour - nowHour : startHour + 24 - nowHour;
  const effectiveHorizon = leadHours + Math.max(0, durationHours - 2) * 0.5;
  const slotSigma = Math.sqrt(baseSigma * baseSigma + Math.pow(15 * Math.sqrt(effectiveHorizon), 2));
  const slotConfidencePct = Math.max(
    10,
    Math.round(evaluation.confidencePct * Math.exp(-effectiveHorizon / 12))
  );

  let usedAnyForecast = false;
  const hourlyBreakdown: HourlySlotBreakdown[] = [];
  const projectedValues: number[] = [];
  const historicalValues: number[] = [];

  for (let i = 0; i < durationHours; i++) {
    const h = (startHour + i) % 24;
    const hHorizon = leadHours + i;
    const hSigma = Math.sqrt(baseSigma * baseSigma + Math.pow(15 * Math.sqrt(hHorizon), 2));
    const proj = projectHourAqi(
      evaluation.estimatedAqi,
      h,
      nowHour,
      hourlyForecastAqi,
      historicalHourlyAqi
    );
    if (proj.usedForecast) usedAnyForecast = true;

    const projRounded = Math.round(proj.value);
    const histVal =
      historicalHourlyAqi && typeof historicalHourlyAqi[h] === 'number' && historicalHourlyAqi[h] > 0
        ? Math.round(historicalHourlyAqi[h])
        : undefined;
    if (typeof histVal === 'number') {
      historicalValues.push(histVal);
    }

    projectedValues.push(proj.value);
    hourlyBreakdown.push({
      hour: h,
      label: formatClockHourLabel(h),
      projectedAqi: projRounded,
      historicalAqi: histVal,
      rangeLow: Math.max(0, Math.round(proj.value - zScore * hSigma)),
      rangeHigh: Math.round(proj.value + zScore * hSigma),
    });
  }

  const avgRaw = projectedValues.reduce((sum, v) => sum + v, 0) / projectedValues.length;
  const peakRaw = Math.max(...projectedValues);
  const minRaw = Math.min(...projectedValues);

  const projectedAverageAqi = Math.round(avgRaw);
  const projectedPeakAqi = Math.round(peakRaw);
  const historicalAverageAqi =
    historicalValues.length > 0
      ? Math.round(historicalValues.reduce((sum, v) => sum + v, 0) / historicalValues.length)
      : undefined;

  const slotRiskScore = Math.round(peakRaw + zScore * slotSigma);
  const rangeLow = Math.max(0, Math.round(minRaw - zScore * slotSigma));
  const rangeHigh = slotRiskScore;

  const dataBasis: CustomTimeSlotEvaluation['dataBasis'] = usedAnyForecast
    ? 'FORECAST_AND_STATIONS'
    : 'HISTORICAL_DIURNAL_AND_STATIONS';

  const histSuffix =
    typeof historicalAverageAqi === 'number'
      ? ` Yesterday averaged ~${historicalAverageAqi} AQI during ${windowLabel}.`
      : '';
  const summary =
    evaluation.tier === 'VERIFIED'
      ? `Expected ~${projectedAverageAqi} AQI (peak ${projectedPeakAqi}) for ${windowLabel}, backed by live local station data.${histSuffix}`
      : `Wide range (${rangeLow}–${rangeHigh} AQI) for ${windowLabel} due to ${
          evaluation.nearestAgeHours > MODEL_CONFIG.STALE_GATE_HOURS ? 'older' : 'distant'
        } station data.${histSuffix}`;

  return {
    evaluation,
    startHour,
    endHour,
    durationHours,
    windowLabel,
    projectedAverageAqi,
    projectedPeakAqi,
    historicalAverageAqi,
    rangeLow,
    rangeHigh,
    slotSigmaAqi: Number(slotSigma.toFixed(1)),
    slotRiskScore,
    slotConfidencePct,
    hourlyBreakdown,
    dataBasis,
    summary,
  };
}

/**
 * Ranks locations specifically for a user-chosen time slot [startHour, endHour)
 * while enforcing the Hard Reliability Gate.
 */
export function rankLocationsForTimeSlot(
  targets: TargetLocation[],
  allStations: StationReading[],
  startHour: number,
  endHour: number,
  nowMs: number = Date.now(),
  hourlyForecastByTargetId?: Record<string, number[]> | number[],
  historicalByTargetId?: Record<string, number[]> | number[],
  options: EvaluationOptions = {}
): CustomTimeSlotEvaluation[] {
  const zScore = options.zScore ?? MODEL_CONFIG.Z_SCORE;
  const enforceHardGate = options.enforceHardGate ?? true;
  const evals = rankLocations(targets, allStations, nowMs, {
    ...options,
    zScore,
    enforceHardGate,
  });

  const hasEligibleVerified =
    enforceHardGate && evals.some((ev) => ev.tier === 'VERIFIED' && ev.riskScore <= 300);

  const slotResults = evals.map((ev) => {
    const forecastArr = Array.isArray(hourlyForecastByTargetId)
      ? hourlyForecastByTargetId
      : hourlyForecastByTargetId?.[ev.target.id];
    const histArr = Array.isArray(historicalByTargetId)
      ? historicalByTargetId
      : historicalByTargetId?.[ev.target.id];

    return evaluateCustomTimeSlot(ev, startHour, endHour, nowMs, forecastArr, histArr, {
      zScore,
      nowHourOverride: options.nowHourOverride,
    });
  });

  return slotResults.sort((a, b) => {
    if (hasEligibleVerified) {
      const aGated = a.evaluation.tier === 'UNVERIFIED';
      const bGated = b.evaluation.tier === 'UNVERIFIED';
      if (aGated !== bGated) return aGated ? 1 : -1;
    }
    return a.slotRiskScore - b.slotRiskScore;
  });
}

/**
 * Unified Model 1 + Model 2 solver: evaluates all locations, enforces the Hard Reliability Gate,
 * projects each location across candidate 2-hour windows, and picks the globally lowest JointRisk pair.
 */
export function findBestLocationAndWindow(
  targets: TargetLocation[],
  allStations: StationReading[],
  nowMs: number = Date.now(),
  hourlyForecastByTargetId?: Record<string, number[]> | number[],
  options: EvaluationOptions = {}
): BestLocationAndWindowResult {
  const zScore = options.zScore ?? MODEL_CONFIG.Z_SCORE;
  const enforceHardGate = options.enforceHardGate ?? true;
  const locationRanks = rankLocations(targets, allStations, nowMs, {
    ...options,
    zScore,
    enforceHardGate,
  });

  const hasEligibleVerified =
    enforceHardGate &&
    locationRanks.some((ev) => ev.tier === 'VERIFIED' && ev.riskScore <= 300);

  const jointItems: JointLocationWindowRecommendation[] = [];
  for (const ev of locationRanks) {
    const forecastArr = Array.isArray(hourlyForecastByTargetId)
      ? hourlyForecastByTargetId
      : hourlyForecastByTargetId?.[ev.target.id];
    const slots = recommendClearWindows(ev, nowMs, forecastArr, {
      zScore,
      nowHourOverride: options.nowHourOverride,
    });
    const bestSlot = slots.find((s) => s.playable) ?? slots[0];
    if (!bestSlot) continue;
    jointItems.push({
      evaluation: ev,
      bestSlot,
      allSlots: slots,
      jointRiskScore: bestSlot.projectedRiskScore,
    });
  }

  jointItems.sort((a, b) => {
    if (hasEligibleVerified) {
      const aGated = a.evaluation.tier === 'UNVERIFIED';
      const bGated = b.evaluation.tier === 'UNVERIFIED';
      if (aGated !== bGated) return aGated ? 1 : -1;
    }
    return a.jointRiskScore - b.jointRiskScore;
  });

  return {
    optimal: jointItems[0] ?? null,
    ranked: jointItems,
  };
}
