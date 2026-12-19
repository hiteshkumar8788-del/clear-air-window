import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  MapPin,
  Radio,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useAppContext } from '../../contexts/AppContext';
import {
  MODEL_CONFIG,
  findBestLocationAndWindow,
  rankLocations,
  recommendClearWindows,
  type LocationEvaluation,
  type ReliabilityTier,
} from '../../lib/aqiEngine';
import {
  createUncertaintyDemoScenario,
  fetchTwoLocationComparison,
  type ComparisonDataBundle,
} from '../../lib/aqiService';
import { searchCities } from '../../services/apiClient';
import type { LocationPoint } from '../../types/api';

const WAQI_TOKEN_KEY = 'clear_air_window_optional_waqi_token_v1';

const QUICK_COMPARE_TARGETS: LocationPoint[] = [
  { name: 'Gorakhpur', admin1: 'Uttar Pradesh', country: 'India', lat: 26.7606, lon: 83.3732 },
  { name: 'Bargadwa', admin1: 'Gorakhpur, Uttar Pradesh', country: 'India', lat: 26.8041, lon: 83.3526 },
  { name: 'New Delhi', admin1: 'Delhi', country: 'India', lat: 28.6139, lon: 77.209 },
  { name: 'Lucknow', admin1: 'Uttar Pradesh', country: 'India', lat: 26.8467, lon: 80.9462 },
  { name: 'Kolkata', admin1: 'West Bengal', country: 'India', lat: 22.5726, lon: 88.3639 },
  { name: 'Bengaluru', admin1: 'Karnataka', country: 'India', lat: 12.9716, lon: 77.5946 },
];

function formatAgeLabel(ageHours: number): string {
  if (!Number.isFinite(ageHours)) return 'No reading';
  const mins = Math.round(ageHours * 60);
  if (mins < 60) return `${mins}m ago`;
  return `${ageHours.toFixed(1)} hr ago`;
}

function formatReportedClock(timestampMs: number): string {
  if (!timestampMs) return 'Unavailable';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      day: '2-digit',
      month: 'short',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toLocaleTimeString();
  }
}

function indiaAqiLabel(aqi: number): { text: string; color: string } {
  if (!Number.isFinite(aqi)) return { text: 'No Data', color: '#64748B' };
  if (aqi <= 50) return { text: 'Good', color: '#16A34A' };
  if (aqi <= 100) return { text: 'Satisfactory', color: '#65A30D' };
  if (aqi <= 200) return { text: 'Moderate', color: '#D97706' };
  if (aqi <= 300) return { text: 'Poor', color: '#EA580C' };
  if (aqi <= 400) return { text: 'Very Poor', color: '#DC2626' };
  return { text: 'Severe', color: '#991B1B' };
}

function tierBadgeClasses(tier: ReliabilityTier): {
  bg: string;
  text: string;
  border: string;
  label: string;
} {
  switch (tier) {
    case 'VERIFIED':
      return {
        bg: 'bg-[var(--low-bg)]',
        text: 'text-[var(--low-text)]',
        border: 'border-[var(--low-border)]',
        label: 'VERIFIED',
      };
    case 'ESTIMATED':
      return {
        bg: 'bg-[#FEF3C7]',
        text: 'text-[#92400E]',
        border: 'border-[#FCD34D]',
        label: 'ESTIMATED',
      };
    case 'UNVERIFIED':
      return {
        bg: 'bg-[var(--high-bg)]',
        text: 'text-[var(--high-text)]',
        border: 'border-[var(--high-border)]',
        label: 'UNVERIFIED',
      };
  }
}

export function LocationUncertaintyComparison() {
  const { selectedLocation, savedLocations, airQuality } = useAppContext();

  const [demoMode, setDemoMode] = useState(false);
  const [safetyZ, setSafetyZ] = useState<0 | 1.28 | 1.645>(MODEL_CONFIG.Z_SCORE as 1.28);
  const [daylightOnly, setDaylightOnly] = useState(false);
  const safetyMode = safetyZ > 0;
  const [loc2DistanceKm, setLoc2DistanceKm] = useState<number>(5);
  const [loc2StaleHours, setLoc2StaleHours] = useState<number>(2);
  const [loc2Query, setLoc2Query] = useState('');
  const [loc2SearchResults, setLoc2SearchResults] = useState<LocationPoint[]>([]);

  // Default Location 2 to a distinct city from Location 1
  const [location2, setLocation2] = useState<LocationPoint>(() => {
    const candidates = [...savedLocations, ...QUICK_COMPARE_TARGETS];
    return (
      candidates.find(
        (c) =>
          c.lat.toFixed(2) !== selectedLocation.lat.toFixed(2) ||
          c.lon.toFixed(2) !== selectedLocation.lon.toFixed(2)
      ) ?? QUICK_COMPARE_TARGETS[0]
    );
  });

  const [waqiToken, setWaqiToken] = useState<string>(() => {
    try {
      return localStorage.getItem(WAQI_TOKEN_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const [bundle, setBundle] = useState<ComparisonDataBundle>(() =>
    createUncertaintyDemoScenario()
  );
  const [selectedTargetId, setSelectedTargetId] = useState<string>('loc-1');
  const [loading, setLoading] = useState(false);

  // Sync Location 2 cleanly if user switches Location 1 to match Location 2
  useEffect(() => {
    if (
      selectedLocation.lat.toFixed(2) === location2.lat.toFixed(2) &&
      selectedLocation.lon.toFixed(2) === location2.lon.toFixed(2)
    ) {
      const nextDistinct = [...savedLocations, ...QUICK_COMPARE_TARGETS].find(
        (c) =>
          c.lat.toFixed(2) !== selectedLocation.lat.toFixed(2) ||
          c.lon.toFixed(2) !== selectedLocation.lon.toFixed(2)
      );
      if (nextDistinct) setLocation2(nextDistinct);
    }
  }, [selectedLocation.lat, selectedLocation.lon, location2.lat, location2.lon, savedLocations]);

  // Autocomplete search for Location 2
  useEffect(() => {
    const q = loc2Query.trim();
    if (q.length < 2) {
      setLoc2SearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await searchCities(q, undefined, 'ALL');
        setLoc2SearchResults(res.slice(0, 5));
      } catch {
        setLoc2SearchResults([]);
      }
    }, 260);
    return () => clearTimeout(t);
  }, [loc2Query]);

  async function loadData(useDemo: boolean, tokenOverride?: string) {
    if (useDemo) {
      const demo = createUncertaintyDemoScenario();
      setBundle(demo);
      setSelectedTargetId(demo.locations[0].id);
      return;
    }

    setLoading(true);
    try {
      const live = await fetchTwoLocationComparison({
        location1: selectedLocation,
        location2,
        loc2DistanceKmOverride: loc2DistanceKm,
        loc2StaleHoursOverride: loc2StaleHours,
        cpcbStations: airQuality?.cpcb_stations,
        waqiToken: tokenOverride ?? waqiToken,
      });
      setBundle(live);
      setSelectedTargetId(live.locations[0]?.id ?? 'loc-1');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData(demoMode);
  }, [
    demoMode,
    selectedLocation.lat,
    selectedLocation.lon,
    selectedLocation.name,
    location2.lat,
    location2.lon,
    location2.name,
    loc2DistanceKm,
    loc2StaleHours,
  ]);

  const effectiveLocations = useMemo(
    () =>
      bundle.locations.map((loc) => ({
        ...loc,
        hasNightLighting: !daylightOnly,
      })),
    [bundle.locations, daylightOnly]
  );

  const rankedEvaluations = useMemo<LocationEvaluation[]>(() => {
    return rankLocations(effectiveLocations, bundle.stations, bundle.nowMs, {
      zScore: safetyZ,
      enforceHardGate: safetyMode,
      nowHourOverride: bundle.nowHourOverride,
    });
  }, [effectiveLocations, bundle.stations, bundle.nowMs, bundle.nowHourOverride, safetyZ, safetyMode]);

  const conservativeMap = useMemo(() => {
    const map = new Map<string, LocationEvaluation>();
    const list = rankLocations(effectiveLocations, bundle.stations, bundle.nowMs, {
      zScore: MODEL_CONFIG.Z_SCORE,
      enforceHardGate: true,
      nowHourOverride: bundle.nowHourOverride,
    });
    for (const item of list) map.set(item.target.id, item);
    return map;
  }, [effectiveLocations, bundle.stations, bundle.nowMs, bundle.nowHourOverride]);

  const activeEvaluation =
    rankedEvaluations.find((ev) => ev.target.id === selectedTargetId) ?? rankedEvaluations[0];

  const activeSlots = useMemo(() => {
    if (!activeEvaluation) return [];
    const forecast = bundle.hourlyForecastAqiByTarget[activeEvaluation.target.id];
    return recommendClearWindows(activeEvaluation, bundle.nowMs, forecast, {
      zScore: safetyZ,
      nowHourOverride: bundle.nowHourOverride,
    });
  }, [
    activeEvaluation,
    bundle.hourlyForecastAqiByTarget,
    bundle.nowMs,
    bundle.nowHourOverride,
    safetyZ,
  ]);

  const jointResult = useMemo(() => {
    return findBestLocationAndWindow(
      effectiveLocations,
      bundle.stations,
      bundle.nowMs,
      bundle.hourlyForecastAqiByTarget,
      {
        zScore: safetyZ,
        enforceHardGate: safetyMode,
        nowHourOverride: bundle.nowHourOverride,
      }
    );
  }, [
    effectiveLocations,
    bundle.stations,
    bundle.nowMs,
    bundle.hourlyForecastAqiByTarget,
    safetyZ,
    safetyMode,
    bundle.nowHourOverride,
  ]);

  const winner = jointResult.optimal?.evaluation ?? rankedEvaluations[0];
  const bestWindowSlot = jointResult.optimal?.bestSlot ?? null;

  const falseLowTrap = useMemo(() => {
    if (!winner) return null;
    const candidates = rankedEvaluations.filter(
      (ev) =>
        ev.target.id !== winner.target.id &&
        ev.rawNearestAqi < winner.rawNearestAqi &&
        ev.tier !== 'VERIFIED'
    );
    if (candidates.length === 0) return null;
    return [...candidates].sort((a, b) => {
      if ((a.tier === 'UNVERIFIED') !== (b.tier === 'UNVERIFIED')) {
        return a.tier === 'UNVERIFIED' ? -1 : 1;
      }
      return a.rawNearestAqi - b.rawNearestAqi;
    })[0];
  }, [rankedEvaluations, winner]);

  const exposureSavingPct = useMemo(() => {
    if (!winner || !bestWindowSlot || !Number.isFinite(winner.estimatedAqi) || winner.estimatedAqi <= 0) {
      return 0;
    }
    const diff = winner.estimatedAqi - bestWindowSlot.projectedAqi;
    return diff > 0 ? Math.round((diff / winner.estimatedAqi) * 100) : 0;
  }, [winner, bestWindowSlot]);

  const quickChoices = useMemo(() => {
    const merged = [...savedLocations, ...QUICK_COMPARE_TARGETS];
    const seen = new Set<string>();
    return merged.filter((item) => {
      const k = `${item.lat.toFixed(2)}_${item.lon.toFixed(2)}`;
      const isLoc1 =
        item.lat.toFixed(2) === selectedLocation.lat.toFixed(2) &&
        item.lon.toFixed(2) === selectedLocation.lon.toFixed(2);
      if (isLoc1 || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [savedLocations, selectedLocation.lat, selectedLocation.lon]);

  function handleSaveWaqiToken(val: string) {
    setWaqiToken(val);
    try {
      if (val.trim()) localStorage.setItem(WAQI_TOKEN_KEY, val.trim());
      else localStorage.removeItem(WAQI_TOKEN_KEY);
    } catch {
      // ignore storage errors
    }
  }

  return (
    <section
      aria-label="Fair uncertainty-aware two-location AQI comparison"
      className="space-y-6 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6 lg:p-8"
    >
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 border-b border-[var(--border-subtle)] pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              Uncertainty-Aware Comparison
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              India NAQI · Station Distance &amp; Staleness Engine
            </span>
          </div>
          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
            Compare Locations Fairly (Distance &amp; Freshness)
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
            Accounts for how far each AQI station is (e.g., next door vs 5+ km away) and when it last reported before ranking locations.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Live Two-Location vs Edge-Case Benchmark Demo */}
          <div
            role="group"
            aria-label="Comparison data mode"
            className="grid grid-cols-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-1 text-xs"
          >
            <button
              type="button"
              onClick={() => setDemoMode(false)}
              aria-pressed={!demoMode}
              className={`min-h-[38px] rounded-[9px] px-3 py-1.5 font-semibold transition ${
                !demoMode
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Live 2-Location Compare
            </button>
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              aria-pressed={demoMode}
              className={`min-h-[38px] rounded-[9px] px-3 py-1.5 font-semibold transition ${
                demoMode
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Winter Smog Demo
            </button>
          </div>

          {/* 3-State Risk Tolerance Selector (Mean z=0, Safety 90% z=1.28, Strict 95% z=1.645) */}
          <div
            role="group"
            aria-label="Safety tolerance mode"
            className="inline-flex rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-1 text-xs"
          >
            {(
              [
                { z: 0, label: 'Mean (z=0)', Icon: ShieldAlert },
                { z: 1.28, label: '90% Safety', Icon: ShieldCheck },
                { z: 1.645, label: '95% Strict', Icon: ShieldCheck },
              ] as const
            ).map((opt) => {
              const active = safetyZ === opt.z;
              const Icon = opt.Icon;
              return (
                <button
                  key={opt.z}
                  type="button"
                  onClick={() => setSafetyZ(opt.z)}
                  aria-pressed={active}
                  className={`inline-flex min-h-[38px] items-center gap-1 rounded-[9px] px-2.5 py-1.5 font-semibold transition ${
                    active
                      ? opt.z === 0
                        ? 'bg-[#DC2626] text-white shadow-sm'
                        : 'bg-[#16A34A] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Two-Location Selector + Location 2 Distance / Staleness Config */}
      {!demoMode && (
        <div className="grid gap-4 rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4 lg:grid-cols-12">
          {/* Location 1 (Near Station) */}
          <div className="min-w-0 space-y-1.5 lg:col-span-3">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              Location 1 (Near · 0.2 km)
            </span>
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
              {selectedLocation.name}
              {selectedLocation.admin1 ? `, ${selectedLocation.admin1}` : ''}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              Active dashboard location.
            </p>
          </div>

          {/* Location 2 Picker */}
          <div className="relative min-w-0 space-y-2 lg:col-span-5">
            <label
              htmlFor="compare-loc2-search"
              className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Location 2 (Compare Against)
            </label>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
              <select
                aria-label="Choose Location 2 preset"
                value={`${location2.lat.toFixed(2)}_${location2.lon.toFixed(2)}`}
                onChange={(e) => {
                  const found = quickChoices.find(
                    (c) => `${c.lat.toFixed(2)}_${c.lon.toFixed(2)}` === e.target.value
                  );
                  if (found) setLocation2(found);
                }}
                className="h-9 min-w-0 flex-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {quickChoices.map((c) => (
                  <option
                    key={`${c.name}-${c.lat}`}
                    value={`${c.lat.toFixed(2)}_${c.lon.toFixed(2)}`}
                  >
                    {c.name}
                    {c.admin1 ? ` (${c.admin1})` : ''}
                  </option>
                ))}
              </select>
              <input
                id="compare-loc2-search"
                type="search"
                value={loc2Query}
                onChange={(e) => setLoc2Query(e.target.value)}
                placeholder="Or search city..."
                className="h-9 min-w-0 w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)] sm:w-36 sm:shrink-0"
              />
            </div>

            {loc2SearchResults.length > 0 && (
              <div className="absolute right-0 top-[calc(100%+4px)] z-30 w-64 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-xl">
                {loc2SearchResults.map((item) => (
                  <button
                    key={`${item.name}-${item.lat}-${item.lon}`}
                    type="button"
                    onClick={() => {
                      setLocation2(item);
                      setLoc2Query('');
                      setLoc2SearchResults([]);
                    }}
                    className="flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-surface-alt)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{item.name}</span>
                    <span className="text-[11px] text-[var(--text-muted)]">{item.admin1 || item.country}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Location 2 Station Distance & Reading Age Controls */}
          <div className="grid min-w-0 grid-cols-2 gap-2.5 lg:col-span-4">
            <div>
              <label
                htmlFor="loc2-dist-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Loc 2 Station Distance
              </label>
              <select
                id="loc2-dist-select"
                value={loc2DistanceKm}
                onChange={(e) => setLoc2DistanceKm(Number(e.target.value))}
                className="mt-1.5 h-9 w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value={0.5}>0.5 km (Near)</option>
                <option value={5}>5.0 km (Far — default)</option>
                <option value={8}>8.0 km (Outskirts)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="loc2-age-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Loc 2 Reading Age
              </label>
              <select
                id="loc2-age-select"
                value={loc2StaleHours}
                onChange={(e) => setLoc2StaleHours(Number(e.target.value))}
                className="mt-1.5 h-9 w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value={0}>Live (~15 min)</option>
                <option value={2}>2 hours stale</option>
                <option value={4}>4 hours stale (&gt;3h gate)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Source Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <Radio className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>{bundle.sourceSummary}</span>
          {bundle.usedCachedStations && (
            <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
              Cached fallback
            </span>
          )}
        </span>

        {!demoMode && (
          <button
            type="button"
            onClick={() => void loadData(false)}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh Comparison
          </button>
        )}
      </div>

      {/* Why Winning Location Ranks #1 Banner */}
      {winner && (
        <div
          role="status"
          style={{
            background:
              safetyMode && winner.tier !== 'UNVERIFIED' ? 'var(--mint-gradient)' : undefined,
          }}
          className={`rounded-[18px] border p-4 sm:p-5 ${
            !safetyMode
              ? 'border-[var(--high-border)] bg-[var(--high-bg)]'
              : winner.tier === 'UNVERIFIED'
                ? 'border-[#F59E0B] bg-[var(--bg-surface-alt)]'
                : 'border-[var(--accent-border)]'
          }`}
        >
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white ${
                !safetyMode
                  ? 'bg-[#dc2626]'
                  : winner.tier === 'UNVERIFIED'
                    ? 'bg-[#D97706]'
                    : 'bg-[#0c6b63]'
              }`}
              aria-hidden="true"
            >
              {safetyMode && winner.tier !== 'UNVERIFIED' ? (
                <Sparkles className="h-4 w-4" />
              ) : (
                <AlertTriangle className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-bold text-[var(--text-primary)]">
                {safetyMode
                  ? winner.tier === 'UNVERIFIED'
                    ? `Conditional Pick: ${winner.target.name} (Risk Ceiling: ${winner.riskScore} AQI — Unverified)`
                    : `Recommended: ${winner.target.name}${
                        bestWindowSlot ? ` · ${bestWindowSlot.label}` : ''
                      } (Location Ceiling: ${
                        Number.isFinite(winner.riskScore) ? `${winner.riskScore}` : 'N/A'
                      }${bestWindowSlot ? ` · JointRisk: ${bestWindowSlot.projectedRiskScore}` : ''} AQI)`
                  : `Safety Mode OFF (z = 0): ${winner.target.name} ranks #1 on Mean (${winner.estimatedAqi} AQI)`}
              </p>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {!safetyMode && winner.tier === 'UNVERIFIED'
                  ? `Warning: ${winner.target.name} has only ${winner.confidencePct}% confidence (${winner.nearestDistanceKm} km away, ${formatAgeLabel(winner.nearestAgeHours)}). Turn Safety Mode ON to penalize stale/distant uncertainty.`
                  : safetyMode && winner.tier === 'UNVERIFIED'
                    ? `Nearby verified location exceeds 300 AQI risk ceiling, so ${winner.target.name} ranked ahead despite only ${winner.confidencePct}% confidence (${winner.nearestDistanceKm} km away, ${formatAgeLabel(winner.nearestAgeHours)}).${
                        bestWindowSlot
                          ? ` Cleanest 2h window: ${bestWindowSlot.label} (projected ${bestWindowSlot.projectedAqi} AQI).`
                          : ''
                      }`
                    : falseLowTrap
                    ? `${falseLowTrap.target.name.split('·')[0].trim()} shows a lower raw reading (${falseLowTrap.rawNearestAqi}), but its nearest station is ${falseLowTrap.nearestDistanceKm} km away and ${formatAgeLabel(falseLowTrap.nearestAgeHours)}.${
                        bestWindowSlot
                          ? ` Best 2h window ${bestWindowSlot.label} cuts estimated exposure${exposureSavingPct > 0 ? ` by ~${exposureSavingPct}%` : ''}.`
                          : ''
                      }`
                    : `${winner.advisory}${
                        bestWindowSlot ? ` Cleanest 2h window: ${bestWindowSlot.label} (projected ${bestWindowSlot.projectedAqi} AQI).` : ''
                      }`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Shared Horizontal 0-500 Uncertainty Range Comparison */}
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[var(--text-primary)] sm:text-lg">
            0–500 India NAQI Uncertainty Ranges
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            Solid tight bar = nearby fresh reading · Wide dashed bar = distant/stale uncertainty
          </span>
        </div>

        <div
          aria-hidden="true"
          className="hidden items-center justify-between px-4 text-[11px] font-medium tabular-nums text-[var(--text-muted)] sm:flex"
        >
          <span>0 (Good)</span>
          <span>100</span>
          <span>200 (Moderate)</span>
          <span>300 (Poor)</span>
          <span>400</span>
          <span>500 (Severe)</span>
        </div>

        <div className="grid gap-3.5">
          {rankedEvaluations.map((ev, idx) => {
            const cons = conservativeMap.get(ev.target.id) ?? ev;
            const badge = tierBadgeClasses(ev.tier);
            const isSelected = activeEvaluation?.target.id === ev.target.id;
            const barLow = safetyMode ? ev.rangeLow : cons.rangeLow;
            const barHigh = safetyMode ? ev.rangeHigh : cons.rangeHigh;
            const barLeftPct = Number.isFinite(barLow) ? Math.min(100, Math.max(0, (barLow / 500) * 100)) : 0;
            const barRightPct = Number.isFinite(barHigh) ? Math.min(100, Math.max(barLeftPct + 2, (barHigh / 500) * 100)) : 0;
            const barWidthPct = Math.max(2, barRightPct - barLeftPct);
            const meanPct = Number.isFinite(ev.estimatedAqi) ? Math.min(100, Math.max(0, (ev.estimatedAqi / 500) * 100)) : 0;
            const aqiMeta = indiaAqiLabel(ev.estimatedAqi);
            const isUnverified = ev.tier === 'UNVERIFIED';

            return (
              <article
                key={ev.target.id}
                className={`rounded-[18px] border p-4 transition sm:p-5 ${
                  isSelected ? 'ring-2 ring-[var(--accent)]' : ''
                } ${
                  isUnverified
                    ? 'border-dashed border-[#D97706] bg-[var(--bg-surface-alt)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#101D2B] px-2 text-xs font-bold text-white">
                        #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedTargetId(ev.target.id)}
                        className="text-left text-sm font-bold text-[var(--text-primary)] hover:text-[var(--accent)] hover:underline sm:text-base"
                      >
                        {ev.target.name}
                      </button>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.border} ${badge.text}`}
                      >
                        {ev.tier === 'VERIFIED' ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {badge.label} · {ev.confidencePct}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        {ev.nearestStationName}:{' '}
                        <strong className="tabular-nums text-[var(--text-primary)]">
                          {Number.isFinite(ev.nearestDistanceKm) ? `${ev.nearestDistanceKm} km` : 'N/A'}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        Last Reported:{' '}
                        <strong
                          className={`tabular-nums ${
                            ev.nearestAgeHours > MODEL_CONFIG.STALE_GATE_HOURS
                              ? 'text-[var(--high-text)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {formatAgeLabel(ev.nearestAgeHours)}
                        </strong>{' '}
                        ({formatReportedClock(ev.nearestLastReportedMs)})
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-row items-baseline justify-between gap-3 border-t border-[var(--border-subtle)] pt-2.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                    {isUnverified ? (
                      <>
                        <div className="sm:text-right">
                          <span className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--high-text)]">
                            Plausible Range
                          </span>
                          <span className="tabular-nums text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                            {Number.isFinite(cons.rangeLow) ? `${cons.rangeLow}–${cons.rangeHigh} AQI` : 'No Data'}
                          </span>
                        </div>
                        <span className="tabular-nums text-xs text-[var(--text-muted)]">
                          Raw: {ev.rawNearestAqi} ({ev.nearestDistanceKm} km, {formatAgeLabel(ev.nearestAgeHours)}
                          {ev.driftFactorApplied !== 1
                            ? `, ${ev.driftFactorApplied > 1 ? '+' : ''}${Math.round((ev.driftFactorApplied - 1) * 100)}% drift`
                            : ''})
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-2 sm:justify-end">
                          <span className="tabular-nums text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                            {Number.isFinite(ev.estimatedAqi) ? ev.estimatedAqi : 'N/A'}
                          </span>
                          <span className="text-xs font-semibold text-[var(--text-muted)]">
                            India NAQI · {aqiMeta.text}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="tabular-nums rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-0.5 font-semibold text-[var(--text-primary)]">
                            Range {cons.rangeLow}–{cons.rangeHigh}
                          </span>
                          <span className="tabular-nums rounded-full bg-[#101D2B] px-2.5 py-0.5 font-bold text-[#A8E6CF]">
                            Risk Score: {ev.riskScore}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {Number.isFinite(barLow) && Number.isFinite(barHigh) && (
                  <div className="mt-4">
                    <div
                      role="img"
                      aria-label={`${ev.target.name}: uncertainty span ${barLow} to ${barHigh} on 0 to 500 India NAQI scale`}
                      className="relative h-6 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]"
                    >
                      {[20, 40, 60, 80].map((pct) => (
                        <span
                          key={pct}
                          aria-hidden="true"
                          className="absolute inset-y-0 border-l border-[var(--border-subtle)]"
                          style={{ left: `${pct}%` }}
                        />
                      ))}

                      <div
                        className={`absolute inset-y-1 rounded-full transition-all duration-300 ${
                          isUnverified ? 'border-2 border-dashed border-[#D97706] opacity-75' : ''
                        }`}
                        style={{
                          left: `${barLeftPct}%`,
                          width: `${barWidthPct}%`,
                          backgroundColor: isUnverified
                            ? 'rgba(245, 158, 11, 0.25)'
                            : ev.tier === 'ESTIMATED'
                              ? 'rgba(234, 179, 8, 0.55)'
                              : aqiMeta.color,
                        }}
                      />

                      <span
                        title={`Adjusted mean: ${ev.estimatedAqi} AQI`}
                        className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#101D2B] shadow"
                        style={{ left: `${meanPct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <p className="inline-flex items-start gap-1.5">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <span>{ev.advisory}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedTargetId(ev.target.id)}
                    className={`shrink-0 rounded-[9px] px-3 py-1 font-semibold transition ${
                      isSelected
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)]'
                    }`}
                  >
                    {isSelected ? 'Inspecting Stations & Windows' : 'Inspect Stations & Windows'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Selected Location Breakdown: Station Timestamps + 2-Hour Clear Windows */}
      {activeEvaluation && (
        <div className="grid gap-6 border-t border-[var(--border-subtle)] pt-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Stations Reporting for {activeEvaluation.target.name.split('·')[0].trim()}
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Exact distance, last-reported time, age, raw reading, and drift-adjusted weight.
              </p>
            </div>

            {activeEvaluation.stationContributions.length === 0 ? (
              <p className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4 text-xs text-[var(--text-secondary)]">
                No air-quality station reported within 15 km / 12 hours of this location.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeEvaluation.stationContributions.map((st) => (
                  <div
                    key={st.stationId}
                    className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[var(--text-primary)]">{st.stationName}</p>
                        <p className="text-[11px] text-[var(--text-muted)]">{st.sourceLabel}</p>
                      </div>
                      <span
                        className={`tabular-nums rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          st.ageHours > MODEL_CONFIG.STALE_GATE_HOURS
                            ? 'bg-[var(--high-bg)] text-[var(--high-text)]'
                            : 'bg-[var(--low-bg)] text-[var(--low-text)]'
                        }`}
                      >
                        {formatAgeLabel(st.ageHours)} · {formatReportedClock(st.timestampMs)}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-4 gap-2 border-t border-[var(--border-subtle)] pt-2 tabular-nums">
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">Distance</span>
                        <strong className="text-[var(--text-primary)]">{st.distanceKm} km</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">Raw AQI</span>
                        <strong className="text-[var(--text-primary)]">{st.rawAqi}</strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">Drift Adj.</span>
                        <strong className="text-[var(--text-primary)]">
                          {st.adjustedAqi} ({st.driftRatio}x)
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] text-[var(--text-muted)]">Weight</span>
                        <strong className="text-[var(--accent)]">{st.weightPct}%</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-3 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Best 2-Hour Clear Air Windows
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Forecast windows scored with growing horizon uncertainty ({activeEvaluation.target.name.split('·')[0].trim()}).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={daylightOnly}
                onClick={() => setDaylightOnly((v) => !v)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                  daylightOnly
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)]'
                }`}
              >
                {daylightOnly ? 'Daylight Only (06–18)' : 'Include Evening'}
              </button>
            </div>

            <div className="space-y-2">
              {activeSlots.map((slot, i) => (
                <div
                  key={slot.startHour}
                  className={`flex flex-col gap-1.5 rounded-[14px] border p-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                    !slot.playable
                      ? 'border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] opacity-60'
                      : i === 0
                        ? 'border-[var(--low-border)] bg-[var(--low-bg)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular-nums text-sm font-bold text-[var(--text-primary)]">
                        {slot.label}
                      </span>
                      {i === 0 && slot.playable && (
                        <span className="rounded-full bg-[#16A34A] px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          Best Window
                        </span>
                      )}
                      {!slot.playable && (
                        <span className="rounded-full bg-[var(--high-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--high-text)]">
                          After Sunset
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">{slot.reason}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 tabular-nums">
                    <div className="text-right">
                      <span className="block text-[10px] text-[var(--text-muted)]">Projected</span>
                      <strong className="text-sm text-[var(--text-primary)]">{slot.projectedAqi} AQI</strong>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] text-[var(--text-muted)]">Risk Ceiling</span>
                      <strong className="text-sm text-[var(--accent)]">{slot.projectedRiskScore}</strong>
                    </div>
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {slot.confidencePct}% conf
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {!demoMode && (
        <details className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3.5 text-xs">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold text-[var(--text-primary)]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            Optional Live Physical Station Feed (WAQI Token)
          </summary>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <label htmlFor="waqi-token-input" className="text-[var(--text-secondary)]">
              WAQI API Token (optional):
            </label>
            <input
              id="waqi-token-input"
              type="password"
              value={waqiToken}
              onChange={(e) => handleSaveWaqiToken(e.target.value)}
              placeholder="Paste free aqicn.org/data-platform/token..."
              className="h-9 flex-1 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)]"
            />
            <button
              type="button"
              onClick={() => void loadData(false, waqiToken)}
              className="h-9 rounded-[10px] bg-[var(--accent)] px-3.5 font-semibold text-[var(--accent-ink)]"
            >
              Fetch Physical Stations
            </button>
          </div>
        </details>
      )}
    </section>
  );
}
