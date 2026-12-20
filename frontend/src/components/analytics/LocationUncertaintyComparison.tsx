import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  LocateFixed,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppContext } from '../../contexts/AppContext';
import { reverseLookupLocation } from '../../services/apiClient';
import {
  evaluateCustomTimeSlot,
  haversineKm,
  MODEL_CONFIG,
  rankLocations,
  rankLocationsForTimeSlot,
  type Coordinates,
  type CustomTimeSlotEvaluation,
  type LocationEvaluation,
  type StationReading,
} from '../../lib/aqiEngine';
import {
  fetchTwoPinLiveData,
  offsetCoords,
  searchAddressOrPlace,
  type AddressSuggestion,
  type PinMapDataBundle,
} from '../../lib/aqiService';

const MAX_AQI_TRACK = 500;

type TimeSelectionMode = 'now' | 'slot';

interface TimePreset {
  id: string;
  label: string;
  mode: TimeSelectionMode;
  startHour?: number;
  endHour?: number;
}

const TIME_PRESETS: TimePreset[] = [
  { id: 'now', label: 'Right Now', mode: 'now' },
  { id: 'morning', label: '6–8 AM', mode: 'slot', startHour: 6, endHour: 8 },
  { id: 'midday-2', label: '12–2 PM', mode: 'slot', startHour: 12, endHour: 14 },
  { id: 'midday-4', label: '12–4 PM', mode: 'slot', startHour: 12, endHour: 16 },
  { id: 'evening', label: '4–6 PM', mode: 'slot', startHour: 16, endHour: 18 },
];

const START_HOURS = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const END_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22];

function formatHourAmPm(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${period}`;
}

function formatHourShort(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h > 12 ? `${h - 12} PM` : `${h} AM`;
}

function formatDistance(km: number): string {
  if (!Number.isFinite(km)) return 'No sensor nearby';
  if (km < 1) return `${Math.max(50, Math.round(km * 1000))} m away`;
  return `${km.toFixed(1)} km away`;
}

function formatAge(hours: number): string {
  if (!Number.isFinite(hours)) return 'Unknown age';
  const mins = Math.round(hours * 60);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const rounded = hours < 10 ? hours.toFixed(1).replace(/\.0$/, '') : Math.round(hours).toString();
  return `${rounded}h ago`;
}

function getIndiaNaqiPalette(
  aqi: number,
  isDark: boolean,
): { label: string; barColor: string; pillBg: string; pillText: string; pillBorder: string } {
  if (!Number.isFinite(aqi)) {
    return {
      label: 'Unavailable',
      barColor: '#64748B',
      pillBg: isDark ? '#1E293B' : '#F1F5F9',
      pillText: isDark ? '#CBD5E1' : '#334155',
      pillBorder: isDark ? '#475569' : '#CBD5E1',
    };
  }
  if (aqi <= 50) {
    return {
      label: 'Good',
      barColor: '#16A34A',
      pillBg: isDark ? '#052E16' : '#DCFCE7',
      pillText: isDark ? '#86EFAC' : '#166534',
      pillBorder: isDark ? '#166534' : '#86EFAC',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Satisfactory',
      barColor: '#65A30D',
      pillBg: isDark ? '#1A2E05' : '#ECFCCB',
      pillText: isDark ? '#BEF264' : '#3F6212',
      pillBorder: isDark ? '#3F6212' : '#BEF264',
    };
  }
  if (aqi <= 200) {
    return {
      label: 'Moderate',
      barColor: '#D97706',
      pillBg: isDark ? '#451A03' : '#FEF3C7',
      pillText: isDark ? '#FCD34D' : '#92400E',
      pillBorder: isDark ? '#92400E' : '#FCD34D',
    };
  }
  if (aqi <= 300) {
    return {
      label: 'Poor',
      barColor: '#EA580C',
      pillBg: isDark ? '#431407' : '#FFEDD5',
      pillText: isDark ? '#FDBA74' : '#9A3412',
      pillBorder: isDark ? '#9A3412' : '#FDBA74',
    };
  }
  if (aqi <= 400) {
    return {
      label: 'Very Poor',
      barColor: '#DC2626',
      pillBg: isDark ? '#450A0A' : '#FEE2E2',
      pillText: isDark ? '#FCA5A5' : '#991B1B',
      pillBorder: isDark ? '#991B1B' : '#FCA5A5',
    };
  }
  return {
    label: 'Severe',
    barColor: '#991B1B',
    pillBg: isDark ? '#4C0519' : '#FFE4E6',
    pillText: isDark ? '#FDA4AF' : '#881337',
    pillBorder: isDark ? '#881337' : '#FDA4AF',
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createPinDivIcon(letter: 'A' | 'B', isDark: boolean): L.DivIcon {
  const fill = letter === 'A' ? '#2563EB' : '#6D28D9';
  const ring = isDark ? '#0F172A' : '#FFFFFF';
  return L.divIcon({
    className: 'caw-custom-pin-icon',
    iconSize: [34, 42],
    iconAnchor: [17, 40],
    popupAnchor: [0, -36],
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;cursor:grab;user-select:none;">
        <div style="
          width:30px;height:30px;border-radius:9999px;
          background:${fill};color:#FFFFFF;
          border:3px solid ${ring};
          box-shadow:0 6px 14px rgba(15,23,42,0.32);
          display:flex;align-items:center;justify-content:center;
          font-weight:800;font-size:13px;font-family:Inter,system-ui,sans-serif;
        ">${letter}</div>
        <div style="
          width:0;height:0;margin-top:-2px;
          border-left:6px solid transparent;
          border-right:6px solid transparent;
          border-top:9px solid ${fill};
          filter:drop-shadow(0 2px 2px rgba(15,23,42,0.22));
        "></div>
      </div>
    `,
  });
}

function findDominantStation(
  target: Coordinates,
  stations: StationReading[],
  nowMs: number,
): StationReading | null {
  let best: StationReading | null = null;
  let bestWeight = -1;

  for (const station of stations) {
    const distanceKm = haversineKm(target, station.location);
    const ageHours = Math.max(0, (nowMs - station.timestampMs) / 3_600_000);
    if (
      distanceKm > MODEL_CONFIG.MAX_SEARCH_RADIUS_KM ||
      ageHours > MODEL_CONFIG.MAX_AGE_HOURS
    ) {
      continue;
    }
    const weight =
      (1 / Math.pow(distanceKm + MODEL_CONFIG.EPSILON_KM, 2)) *
      Math.exp(-ageHours / MODEL_CONFIG.TAU_HR);
    if (weight > bestWeight) {
      bestWeight = weight;
      best = station;
    }
  }

  return best;
}

function buildVerdict(params: {
  timeMode: TimeSelectionMode;
  nowWinner?: LocationEvaluation;
  nowLoser?: LocationEvaluation;
  slotWinner?: CustomTimeSlotEvaluation;
  slotLoser?: CustomTimeSlotEvaluation;
}): { headline: string; winnerId: string | null; isPositiveClear: boolean } {
  const { timeMode, nowWinner, nowLoser, slotWinner, slotLoser } = params;

  if (!nowWinner || !nowLoser) {
    return {
      headline: 'Place Location A and Location B on the map to compare air quality and reliability.',
      winnerId: null,
      isPositiveClear: false,
    };
  }

  if (!Number.isFinite(nowWinner.estimatedAqi)) {
    return {
      headline:
        'No monitoring stations reporting within 15 km — move a pin closer to a city or try Demo Mode.',
      winnerId: null,
      isPositiveClear: false,
    };
  }

  if (timeMode === 'slot' && slotWinner && slotLoser) {
    const winLabel = slotWinner.evaluation.target.id === 'pin-a' ? 'Location A' : 'Location B';
    const loseLabel = slotLoser.evaluation.target.id === 'pin-a' ? 'Location A' : 'Location B';
    const slotText = slotWinner.windowLabel;

    if (
      slotWinner.evaluation.tier === 'VERIFIED' &&
      slotLoser.evaluation.tier === 'UNVERIFIED'
    ) {
      return {
        headline: `For ${slotText}, ${winLabel} is cleaner and more reliable (~${slotWinner.projectedAverageAqi} AQI avg, live sensor ${formatDistance(
          slotWinner.evaluation.nearestDistanceKm,
        )}). ${loseLabel}'s data is ${formatAge(
          slotLoser.evaluation.nearestAgeHours,
        )} and ${formatDistance(slotLoser.evaluation.nearestDistanceKm)} (${slotLoser.rangeLow}–${slotLoser.rangeHigh} AQI range).`,
        winnerId: slotWinner.evaluation.target.id,
        isPositiveClear: true,
      };
    }

    if (Math.abs(slotWinner.projectedAverageAqi - slotLoser.projectedAverageAqi) <= 12) {
      return {
        headline: `For ${slotText}, both locations forecast similar AQI (~${slotWinner.projectedAverageAqi} AQI). ${winLabel} is backed by fresher nearby data (${formatDistance(
          slotWinner.evaluation.nearestDistanceKm,
        )}).`,
        winnerId: slotWinner.evaluation.target.id,
        isPositiveClear: true,
      };
    }

    return {
      headline: `For ${slotText}, ${winLabel} is projected cleaner (~${slotWinner.projectedAverageAqi} AQI avg) and more reliable than ${loseLabel} (${
        slotLoser.evaluation.tier === 'UNVERIFIED'
          ? `${slotLoser.rangeLow}–${slotLoser.rangeHigh} AQI uncertain range`
          : `~${slotLoser.projectedAverageAqi} AQI avg`
      }).`,
      winnerId: slotWinner.evaluation.target.id,
      isPositiveClear: true,
    };
  }

  const winLabel = nowWinner.target.id === 'pin-a' ? 'Location A' : 'Location B';
  const loseLabel = nowLoser.target.id === 'pin-a' ? 'Location A' : 'Location B';

  if (nowWinner.tier === 'VERIFIED' && nowLoser.tier === 'UNVERIFIED') {
    return {
      headline: `Right now, ${winLabel} is safer — live sensor ${formatDistance(
        nowWinner.nearestDistanceKm,
      )}. ${loseLabel}'s reading is ${formatAge(
        nowLoser.nearestAgeHours,
      )} and ${formatDistance(nowLoser.nearestDistanceKm)}.`,
      winnerId: nowWinner.target.id,
      isPositiveClear: true,
    };
  }

  if (Math.abs(nowWinner.estimatedAqi - nowLoser.estimatedAqi) <= 15) {
    if (nowWinner.tier !== nowLoser.tier) {
      return {
        headline: `Right now, ${winLabel} has more reliable air readings (~${nowWinner.estimatedAqi} AQI, sensor ${formatDistance(
          nowWinner.nearestDistanceKm,
        )}). ${loseLabel} carries a wider range (${nowLoser.rangeLow}–${nowLoser.rangeHigh} AQI, sensor ${formatDistance(
          nowLoser.nearestDistanceKm,
        )}).`,
        winnerId: nowWinner.target.id,
        isPositiveClear: true,
      };
    }
    return {
      headline: `Both locations have similar air quality right now (~${nowWinner.estimatedAqi} AQI). ${winLabel} has a closer sensor (${formatDistance(
        nowWinner.nearestDistanceKm,
      )}).`,
      winnerId: nowWinner.target.id,
      isPositiveClear: true,
    };
  }

  return {
    headline: `Right now, ${winLabel} is cleaner (~${nowWinner.estimatedAqi} AQI, sensor ${formatDistance(
      nowWinner.nearestDistanceKm,
    )}) compared to ${loseLabel} (${
      nowLoser.tier === 'UNVERIFIED'
        ? `${nowLoser.rangeLow}–${nowLoser.rangeHigh} AQI uncertain`
        : `~${nowLoser.estimatedAqi} AQI`
    }).`,
    winnerId: nowWinner.target.id,
    isPositiveClear: true,
  };
}

interface AddressSearchFieldProps {
  letter: 'A' | 'B';
  label: string;
  placeholder: string;
  onSelectAddress: (coords: Coordinates, areaLabel: string) => void;
}

const AddressSearchField: React.FC<AddressSearchFieldProps> = ({
  letter,
  label,
  placeholder,
  onSelectAddress,
}) => {
  const badgeColor = letter === 'A' ? '#2563EB' : '#6D28D9';
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: PointerEvent) {
      if (containerRef.current && e.target instanceof Node && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setErrorText(null);
      try {
        const res = await searchAddressOrPlace(trimmed);
        if (!cancelled) {
          setSuggestions(res);
          setDropdownOpen(res.length > 0);
        }
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const applySuggestion = (item: AddressSuggestion) => {
    setQuery(item.shortName);
    setSuggestions([]);
    setDropdownOpen(false);
    setErrorText(null);
    onSelectAddress({ lat: item.lat, lng: item.lng }, item.shortName);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    if (suggestions.length > 0) {
      applySuggestion(suggestions[0]);
      return;
    }

    setSearching(true);
    setErrorText(null);
    try {
      const res = await searchAddressOrPlace(trimmed);
      if (res.length > 0) {
        applySuggestion(res[0]);
      } else {
        setErrorText('Address not found — try adding city name (e.g. Connaught Place, Delhi).');
      }
    } catch {
      setErrorText('Could not look up that address right now.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={`caw-address-${letter}`}
        className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
      >
        <span
          className="w-4 h-4 rounded-full text-white text-[10px] font-bold inline-flex items-center justify-center shrink-0"
          style={{ backgroundColor: badgeColor }}
        >
          {letter}
        </span>
        <span>{label}</span>
      </label>

      <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id={`caw-address-${letter}`}
            type="text"
            value={query}
            onFocus={() => {
              if (suggestions.length > 0) setDropdownOpen(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setErrorText(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setDropdownOpen(false);
              }
            }}
            placeholder={placeholder}
            aria-autocomplete="list"
            className="w-full rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] py-2 pl-8 pr-8 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSuggestions([]);
                setDropdownOpen(false);
                setErrorText(null);
              }}
              aria-label={`Clear Location ${letter} address`}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={searching || query.trim().length < 2}
          className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50 shrink-0"
        >
          {searching ? '...' : 'Set Pin'}
        </button>
      </form>

      {errorText && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-[var(--high-text)]">
          {errorText}
        </p>
      )}

      {dropdownOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label={`Address matches for Location ${letter}`}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-[500] max-h-56 overflow-y-auto rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-xl"
        >
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => applySuggestion(item)}
                className="w-full rounded-[8px] px-2.5 py-2 text-left transition hover:bg-[var(--bg-surface-alt)]"
              >
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {item.shortName}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {item.displayAddress}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

interface PinComparisonCardProps {
  letter: 'A' | 'B';
  areaName: string;
  evaluation?: LocationEvaluation;
  slotEvaluation?: CustomTimeSlotEvaluation;
  timeMode: TimeSelectionMode;
  isWinner: boolean;
  isActivePlacement: boolean;
  isDark: boolean;
  onSelectPlacement: () => void;
  onPickSlot: (startHour: number, endHour: number) => void;
}

const PinComparisonCard: React.FC<PinComparisonCardProps> = ({
  letter,
  areaName,
  evaluation,
  slotEvaluation,
  timeMode,
  isWinner,
  isActivePlacement,
  isDark,
  onSelectPlacement,
  onPickSlot,
}) => {
  const pinColor = letter === 'A' ? '#2563EB' : '#6D28D9';
  const hasReading = Boolean(evaluation && Number.isFinite(evaluation.estimatedAqi));
  const tier = evaluation?.tier ?? 'UNVERIFIED';

  const isSlotMode = timeMode === 'slot' && Boolean(slotEvaluation);
  const headlineValue = isSlotMode
    ? slotEvaluation!.projectedAverageAqi
    : evaluation?.estimatedAqi ?? NaN;
  const activeLow = isSlotMode ? slotEvaluation!.rangeLow : evaluation?.rangeLow ?? 0;
  const activeHigh = isSlotMode ? slotEvaluation!.rangeHigh : evaluation?.rangeHigh ?? 0;
  const activeConfidence = isSlotMode
    ? slotEvaluation!.slotConfidencePct
    : evaluation?.confidencePct ?? 0;

  const palette = getIndiaNaqiPalette(headlineValue, isDark);

  const barLeftPct = hasReading
    ? Math.max(0, Math.min(100, (activeLow / MAX_AQI_TRACK) * 100))
    : 0;
  const barRightPct = hasReading
    ? Math.max(barLeftPct + 2, Math.min(100, (activeHigh / MAX_AQI_TRACK) * 100))
    : 0;
  const barWidthPct = Math.max(4, barRightPct - barLeftPct);
  const pointPct = hasReading
    ? Math.max(1, Math.min(99, (headlineValue / MAX_AQI_TRACK) * 100))
    : 0;

  let trustText = 'No sensor nearby';
  let trustBg = 'var(--bg-surface-alt)';
  let trustTextCol = 'var(--text-secondary)';
  let trustBorder = 'var(--border-subtle)';
  let trustIcon = (
    <AlertTriangle className="w-3.5 h-3.5 shrink-0" style={{ color: '#D97706' }} aria-hidden="true" />
  );

  if (evaluation && hasReading) {
    const dist = formatDistance(evaluation.nearestDistanceKm);
    const age = formatAge(evaluation.nearestAgeHours);

    if (tier === 'VERIFIED') {
      trustText = `Live · ${dist} · ${age}`;
      trustBg = 'var(--low-bg)';
      trustTextCol = 'var(--low-text)';
      trustBorder = 'var(--low-border)';
      trustIcon = (
        <CheckCircle2
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: 'var(--low-text)' }}
          aria-hidden="true"
        />
      );
    } else if (tier === 'ESTIMATED') {
      trustText = `Nearby · ${dist} · ${age}`;
      trustBg = isDark ? '#451A03' : '#FFFBEB';
      trustTextCol = isDark ? '#FCD34D' : '#92400E';
      trustBorder = isDark ? '#92400E' : '#FCD34D';
      trustIcon = (
        <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: trustTextCol }} aria-hidden="true" />
      );
    } else {
      const reasonWord =
        evaluation.nearestAgeHours > MODEL_CONFIG.STALE_GATE_HOURS
          ? 'Old data'
          : evaluation.nearestDistanceKm > MODEL_CONFIG.DIST_GATE_KM
          ? 'Far sensor'
          : 'Uncertain';
      trustText = `${reasonWord} · ${dist} · ${age}`;
      trustBg = isDark ? '#451A03' : '#FFFBEB';
      trustTextCol = isDark ? '#FCD34D' : '#92400E';
      trustBorder = isDark ? '#92400E' : '#FCD34D';
      trustIcon = (
        <AlertTriangle
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: trustTextCol }}
          aria-hidden="true"
        />
      );
    }
  }

  const displayTitle = areaName.startsWith('Location ')
    ? areaName
    : `Location ${letter} · ${areaName}`;

  const winnerSurfaceBg = isDark
    ? 'linear-gradient(155deg, rgba(16, 66, 56, 0.94) 0%, rgba(23, 43, 58, 0.98) 100%)'
    : 'var(--mint-gradient)';

  return (
    <article
      className="relative overflow-hidden flex flex-col justify-between rounded-[20px] p-5 transition-all"
      style={{
        background: isWinner && hasReading ? winnerSurfaceBg : 'var(--bg-surface)',
        borderWidth: isWinner && hasReading ? '2px' : '1px',
        borderStyle: tier === 'UNVERIFIED' && hasReading && !isActivePlacement && !isWinner ? 'dashed' : 'solid',
        borderColor: isActivePlacement
          ? pinColor
          : isWinner && hasReading
          ? '#16A34A'
          : 'var(--border-subtle)',
        boxShadow:
          isWinner && hasReading
            ? '0 14px 32px -8px rgba(22, 163, 74, 0.28), var(--card-shadow)'
            : isActivePlacement
            ? `0 0 0 2px ${pinColor}33`
            : 'var(--card-shadow)',
      }}
    >
      {isWinner && hasReading && (
        <div
          className="absolute inset-x-0 top-0 h-1.5"
          style={{
            background: 'linear-gradient(90deg, #16A34A 0%, #10B981 55%, #0C6B63 100%)',
          }}
          aria-hidden="true"
        />
      )}
      <div>
        {/* Card Header (zero coordinates shown) */}
        <div className={`flex items-start justify-between gap-2.5 ${isWinner && hasReading ? 'pt-1' : ''}`}>
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className="w-8 h-8 rounded-full text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5 shadow-md"
              style={{ backgroundColor: pinColor }}
            >
              {letter}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                  {displayTitle}
                </h3>
                {isWinner && hasReading && (
                  <span
                    className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full shadow-sm"
                    style={{
                      backgroundColor: isDark ? '#22C55E' : '#16A34A',
                      color: isDark ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Cleaner &amp; Reliable
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {evaluation && hasReading
                  ? evaluation.nearestStationName
                  : 'Drop pin near an area to inspect'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSelectPlacement}
            aria-pressed={isActivePlacement}
            className="text-xs font-semibold px-3 py-1.5 rounded-[10px] border transition-colors shrink-0"
            style={{
              backgroundColor: isActivePlacement ? pinColor : 'var(--bg-surface)',
              color: isActivePlacement ? '#FFFFFF' : 'var(--text-primary)',
              borderColor: isActivePlacement ? pinColor : 'var(--border-subtle)',
            }}
          >
            {isActivePlacement ? `Placing ${letter}` : `Move ${letter}`}
          </button>
        </div>

        {/* Selected Time Context + Main AQI Metric */}
        <div className="mt-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            {isSlotMode
              ? `Selected slot · ${slotEvaluation!.windowLabel} (${slotEvaluation!.durationHours}h)`
              : 'Current reading'}
          </div>

          {!hasReading ? (
            <div className="text-lg font-semibold text-[var(--text-secondary)]">
              No stations within 15 km
            </div>
          ) : tier === 'VERIFIED' ? (
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-3xl font-extrabold tabular-nums tracking-tight text-[var(--text-primary)]">
                  {isSlotMode ? `~${headlineValue} AQI avg` : `${headlineValue} AQI`}
                </span>
                <span
                  className="text-xs font-semibold px-2.5 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: palette.pillBg,
                    color: palette.pillText,
                    borderColor: palette.pillBorder,
                  }}
                >
                  {palette.label}
                </span>
              </div>
              {isSlotMode && (
                <p className="text-xs text-[var(--text-secondary)] mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Peak in slot: <strong className="text-[var(--text-primary)]">{slotEvaluation!.projectedPeakAqi}</strong>
                  </span>
                  <span>
                    Range: <strong className="text-[var(--text-primary)]">{activeLow}–{activeHigh}</strong>
                  </span>
                  {typeof slotEvaluation!.historicalAverageAqi === 'number' && (
                    <span className="inline-flex items-center gap-1">
                      <History className="w-3 h-3 text-[var(--accent)]" aria-hidden="true" />
                      Prev. day record: <strong className="text-[var(--text-primary)]">~{slotEvaluation!.historicalAverageAqi}</strong>
                    </span>
                  )}
                </p>
              )}
            </div>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-2xl sm:text-3xl font-extrabold tabular-nums tracking-tight"
                  style={{ color: isDark ? '#FCD34D' : '#B45309' }}
                >
                  {activeLow}–{activeHigh} AQI
                </span>
                <span
                  className="text-xs font-semibold px-2.5 py-0.5 rounded-full border"
                  style={{
                    backgroundColor: isDark ? '#451A03' : '#FEF3C7',
                    color: isDark ? '#FCD34D' : '#92400E',
                    borderColor: isDark ? '#92400E' : '#FCD34D',
                  }}
                >
                  {tier === 'ESTIMATED' ? `Est. ~${headlineValue}` : 'Uncertain'}
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1.5 leading-relaxed">
                Latest station raw: {evaluation!.rawNearestAqi} AQI ({formatDistance(evaluation!.nearestDistanceKm)},{' '}
                {formatAge(evaluation!.nearestAgeHours)}
                {evaluation!.nearestAgeHours >= 1.0
                  ? ' — likely changed since then)'
                  : ' — wider range due to distance)'}
                {isSlotMode && typeof slotEvaluation!.historicalAverageAqi === 'number'
                  ? ` · Prev. day slot record: ~${slotEvaluation!.historicalAverageAqi} AQI`
                  : ''}
              </p>
            </div>
          )}
        </div>

        {/* Clean Trust Pill + Confidence */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border"
            style={{
              backgroundColor: trustBg,
              color: trustTextCol,
              borderColor: trustBorder,
            }}
          >
            {trustIcon}
            <span>{trustText}</span>
          </span>
          {hasReading && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold tabular-nums shadow-sm"
              style={
                activeConfidence >= 55
                  ? {
                      backgroundColor: isDark ? '#064E3B' : '#DCFCE7',
                      color: isDark ? '#6EE7B7' : '#14532D',
                      borderColor: isDark ? '#10B981' : '#22C55E',
                    }
                  : activeConfidence >= 25
                  ? {
                      backgroundColor: isDark ? '#451A03' : '#FEF3C7',
                      color: isDark ? '#FCD34D' : '#92400E',
                      borderColor: isDark ? '#D97706' : '#F59E0B',
                    }
                  : {
                      backgroundColor: isDark ? '#431407' : '#FFEDD5',
                      color: isDark ? '#FDBA74' : '#9A3412',
                      borderColor: isDark ? '#EA580C' : '#F97316',
                    }
              }
            >
              <span className="text-sm font-extrabold leading-none">{activeConfidence}%</span>
              <span>reliability</span>
            </span>
          )}
        </div>

        {/* Shared 0–500 Horizontal Uncertainty Track */}
        <div className="mt-4">
          <div className="flex justify-between text-[11px] font-medium text-[var(--text-muted)] tabular-nums mb-1.5">
            <span>0 · Good</span>
            <span>Estimated range ({activeLow}–{activeHigh})</span>
            <span>500 · Severe</span>
          </div>
          <div
            className="relative h-3 rounded-full overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]"
            role="img"
            aria-label={
              hasReading
                ? `Location ${letter} estimated AQI range ${activeLow} to ${activeHigh}`
                : `Location ${letter} AQI unavailable`
            }
          >
            {hasReading && (
              <>
                <div
                  className="absolute top-0.5 bottom-0.5 rounded-full transition-all duration-300"
                  style={{
                    left: `${barLeftPct}%`,
                    width: `${barWidthPct}%`,
                    backgroundColor:
                      tier === 'UNVERIFIED' ? 'rgba(217, 119, 6, 0.28)' : palette.barColor,
                    opacity: tier === 'VERIFIED' ? 0.92 : 0.72,
                    border:
                      tier === 'UNVERIFIED' ? '1.5px dashed #D97706' : undefined,
                  }}
                />
                <div
                  className="absolute top-0 bottom-0 w-1.5 rounded-full shadow"
                  style={{
                    left: `calc(${pointPct}% - 3px)`,
                    backgroundColor: isDark ? '#F8FAFC' : '#0F172A',
                  }}
                  title={`Best estimate: ${headlineValue} AQI`}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Slot Strip: Hourly breakdown in Slot mode OR quick slot triggers in Now mode */}
      <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)]">
        {isSlotMode && slotEvaluation && slotEvaluation.hourlyBreakdown.length > 0 ? (
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-2">
              <span className="font-medium">Hour-by-hour ({slotEvaluation.windowLabel})</span>
              <span className="text-[11px] text-[var(--text-muted)]">
                {slotEvaluation.dataBasis === 'FORECAST_AND_STATIONS'
                  ? 'Stations + hourly forecast'
                  : 'Stations + historical curve'}
              </span>
            </div>
            <div
              className={`grid gap-2 ${
                slotEvaluation.hourlyBreakdown.length === 1
                  ? 'grid-cols-1'
                  : slotEvaluation.hourlyBreakdown.length === 2
                  ? 'grid-cols-2'
                  : slotEvaluation.hourlyBreakdown.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {slotEvaluation.hourlyBreakdown.map((hr) => (
                <div
                  key={hr.hour}
                  className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-2 text-center"
                >
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    {formatHourShort(hr.hour)}
                  </div>
                  <div className="text-sm font-bold tabular-nums text-[var(--text-primary)] mt-0.5">
                    ~{hr.projectedAqi}
                  </div>
                  {typeof hr.historicalAqi === 'number' && (
                    <div className="text-[10px] text-[var(--text-muted)] tabular-nums mt-0.5">
                      prev ~{hr.historicalAqi}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] mb-2">
              <span className="font-medium">Check a specific play window</span>
              <span className="text-[11px] text-[var(--text-muted)]">Click to compare slot</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { label: '12–2 PM', s: 12, e: 14 },
                { label: '12–4 PM', s: 12, e: 16 },
                { label: '4–6 PM', s: 16, e: 18 },
              ].map((quick) => (
                <button
                  key={quick.label}
                  type="button"
                  onClick={() => onPickSlot(quick.s, quick.e)}
                  className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  {quick.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

export const LocationUncertaintyComparison: React.FC = () => {
  const { theme, selectedLocation, airQuality, setTwoPinComparison } = useAppContext();
  const isDark = theme === 'dark';

  const defaultPinA = useMemo<Coordinates>(
    () => ({ lat: selectedLocation.lat, lng: selectedLocation.lon }),
    [selectedLocation.lat, selectedLocation.lon],
  );
  const defaultPinB = useMemo<Coordinates>(
    () => offsetCoords(selectedLocation.lat, selectedLocation.lon, 6.5, 225),
    [selectedLocation.lat, selectedLocation.lon],
  );

  const [pinA, setPinA] = useState<Coordinates>(defaultPinA);
  const [pinB, setPinB] = useState<Coordinates>(defaultPinB);
  const [pinAName, setPinAName] = useState<string>(selectedLocation.name || 'Location A');
  const [pinBName, setPinBName] = useState<string>('Location B');
  const [activePin, setActivePin] = useState<'A' | 'B'>('A');
  const [timeMode, setTimeMode] = useState<TimeSelectionMode>('slot');
  const [startHour, setStartHour] = useState<number>(12);
  const [endHour, setEndHour] = useState<number>(14);
  const [safetyMode, setSafetyMode] = useState<'protective' | 'average'>('protective');
  const [detailsOpen, setDetailsOpen] = useState<boolean>(false);
  const [bundle, setBundle] = useState<PinMapDataBundle | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const markerARef = useRef<L.Marker | null>(null);
  const markerBRef = useRef<L.Marker | null>(null);
  const lastFetchedAreaRef = useRef<{ a: Coordinates; b: Coordinates } | null>(null);
  const refetchTimerRef = useRef<number | null>(null);
  const activePinRef = useRef<'A' | 'B'>(activePin);

  useEffect(() => {
    activePinRef.current = activePin;
  }, [activePin]);

  const loadLiveBundle = useCallback(
    async (nextA: Coordinates, nextB: Coordinates) => {
      setIsLoading(true);
      setStatusMessage(null);
      try {
        const result = await fetchTwoPinLiveData({
          pinA: nextA,
          pinB: nextB,
          cpcbStations: airQuality?.cpcb_stations,
        });
        setBundle(result);
        lastFetchedAreaRef.current = { a: nextA, b: nextB };
      } catch {
        setStatusMessage('Could not refresh station readings right now. Showing last available data.');
      } finally {
        setIsLoading(false);
      }
    },
    [airQuality?.cpcb_stations],
  );

  // Sync Pin A when global selectedLocation changes
  useEffect(() => {
    const nextA = { lat: selectedLocation.lat, lng: selectedLocation.lon };
    const nextB = offsetCoords(selectedLocation.lat, selectedLocation.lon, 6.5, 225);
    setPinA(nextA);
    setPinB(nextB);
    setPinAName(selectedLocation.name || 'Location A');
    setPinBName('Location B');
    void loadLiveBundle(nextA, nextB);
    void reverseLookupLocation(nextB.lat, nextB.lng)
      .then((loc) => setPinBName(loc.name))
      .catch(() => undefined);
  }, [selectedLocation.lat, selectedLocation.lon, selectedLocation.name, loadLiveBundle]);

  const handleMovePin = useCallback(
    (which: 'A' | 'B', coords: Coordinates, explicitLabel?: string) => {
      const nextA = which === 'A' ? coords : pinA;
      const nextB = which === 'B' ? coords : pinB;

      if (which === 'A') {
        setPinA(coords);
        if (explicitLabel) {
          setPinAName(explicitLabel);
        } else {
          setPinAName('Looking up area...');
          void reverseLookupLocation(coords.lat, coords.lng)
            .then((loc) => setPinAName(loc.name))
            .catch(() => setPinAName('Location A'));
        }
      } else {
        setPinB(coords);
        if (explicitLabel) {
          setPinBName(explicitLabel);
        } else {
          setPinBName('Looking up area...');
          void reverseLookupLocation(coords.lat, coords.lng)
            .then((loc) => setPinBName(loc.name))
            .catch(() => setPinBName('Location B'));
        }
      }

      const prev = lastFetchedAreaRef.current;
      const needsRefetch =
        !prev ||
        Math.min(haversineKm(nextA, prev.a), haversineKm(nextA, prev.b)) > 10 ||
        Math.min(haversineKm(nextB, prev.a), haversineKm(nextB, prev.b)) > 10;

      if (needsRefetch) {
        if (refetchTimerRef.current) {
          window.clearTimeout(refetchTimerRef.current);
        }
        refetchTimerRef.current = window.setTimeout(() => {
          void loadLiveBundle(nextA, nextB);
        }, 350);
      }
    },
    [loadLiveBundle, pinA, pinB],
  );

  const handleMovePinRef = useRef(handleMovePin);
  useEffect(() => {
    handleMovePinRef.current = handleMovePin;
  }, [handleMovePin]);

  const handleSelectAddress = useCallback(
    (which: 'A' | 'B', coords: Coordinates, label: string) => {
      setActivePin(which);
      handleMovePin(which, coords, label);
      const nextA = which === 'A' ? coords : pinA;
      const nextB = which === 'B' ? coords : pinB;
      mapRef.current?.fitBounds(
        L.latLngBounds([nextA.lat, nextA.lng], [nextB.lat, nextB.lng]),
        { padding: [65, 65], maxZoom: 13 },
      );
    },
    [handleMovePin, pinA, pinB],
  );

  const handleUseMyLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMessage('Location access is not supported in this browser.');
      return;
    }
    setStatusMessage('Detecting your current location...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setStatusMessage(null);
        setActivePin('A');
        handleMovePin('A', coords);
        mapRef.current?.setView([coords.lat, coords.lng], 12, { animate: true });
      },
      () => {
        setStatusMessage('Location permission was declined. Drag Pin A on the map instead.');
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, [handleMovePin]);

  const handlePickPreset = (preset: TimePreset) => {
    if (preset.mode === 'now') {
      setTimeMode('now');
      return;
    }
    setTimeMode('slot');
    if (typeof preset.startHour === 'number') setStartHour(preset.startHour);
    if (typeof preset.endHour === 'number') setEndHour(preset.endHour);
  };

  const handleStartHourChange = (nextStart: number) => {
    setTimeMode('slot');
    setStartHour(nextStart);
    if (endHour <= nextStart) {
      setEndHour(Math.min(22, nextStart + 2));
    }
  };

  const handleEndHourChange = (nextEnd: number) => {
    setTimeMode('slot');
    setEndHour(Math.max(startHour + 1, nextEnd));
  };

  // Evaluate both live (Model 1) and selected custom slot [startHour, endHour)
  const targets = useMemo(
    () => [
      { id: 'pin-a', name: pinAName, location: pinA, hasNightLighting: true },
      { id: 'pin-b', name: pinBName, location: pinB, hasNightLighting: true },
    ],
    [pinA, pinAName, pinB, pinBName],
  );

  const zScore = safetyMode === 'protective' ? MODEL_CONFIG.Z_SCORE : 0;
  const stations = bundle?.stations ?? [];
  const nowMs = bundle?.nowMs ?? Date.now();

  const rankedNow = useMemo(
    () =>
      rankLocations(targets, stations, nowMs, {
        zScore,
        enforceHardGate: safetyMode === 'protective',
        nowHourOverride: bundle?.nowHourOverride,
      }),
    [bundle?.nowHourOverride, nowMs, safetyMode, stations, targets, zScore],
  );

  const rankedSlot = useMemo(
    () =>
      rankLocationsForTimeSlot(
        targets,
        stations,
        startHour,
        endHour,
        nowMs,
        {
          'pin-a': bundle?.hourlyForecastByPin.A ?? [],
          'pin-b': bundle?.hourlyForecastByPin.B ?? [],
        },
        {
          'pin-a': bundle?.historicalBaselineByPin.A ?? [],
          'pin-b': bundle?.historicalBaselineByPin.B ?? [],
        },
        {
          zScore,
          enforceHardGate: safetyMode === 'protective',
          nowHourOverride: bundle?.nowHourOverride,
        },
      ),
    [
      bundle?.historicalBaselineByPin.A,
      bundle?.historicalBaselineByPin.B,
      bundle?.hourlyForecastByPin.A,
      bundle?.hourlyForecastByPin.B,
      bundle?.nowHourOverride,
      endHour,
      nowMs,
      safetyMode,
      startHour,
      stations,
      targets,
      zScore,
    ],
  );

  const evalA = rankedNow.find((e) => e.target.id === 'pin-a');
  const evalB = rankedNow.find((e) => e.target.id === 'pin-b');
  const slotEvalA =
    rankedSlot.find((s) => s.evaluation.target.id === 'pin-a') ??
    (evalA
      ? evaluateCustomTimeSlot(
          evalA,
          startHour,
          endHour,
          nowMs,
          bundle?.hourlyForecastByPin.A,
          bundle?.historicalBaselineByPin.A,
          { zScore, nowHourOverride: bundle?.nowHourOverride },
        )
      : undefined);
  const slotEvalB =
    rankedSlot.find((s) => s.evaluation.target.id === 'pin-b') ??
    (evalB
      ? evaluateCustomTimeSlot(
          evalB,
          startHour,
          endHour,
          nowMs,
          bundle?.hourlyForecastByPin.B,
          bundle?.historicalBaselineByPin.B,
          { zScore, nowHourOverride: bundle?.nowHourOverride },
        )
      : undefined);

  const verdict = useMemo(
    () =>
      buildVerdict({
        timeMode,
        nowWinner: rankedNow[0],
        nowLoser: rankedNow[1],
        slotWinner: rankedSlot[0],
        slotLoser: rankedSlot[1],
      }),
    [rankedNow, rankedSlot, timeMode],
  );

  // Share latest comparison state with Ask AI via AppContext
  useEffect(() => {
    if (!evalA || !evalB || !Number.isFinite(evalA.estimatedAqi) || !Number.isFinite(evalB.estimatedAqi)) {
      return;
    }
    setTwoPinComparison({
      pinA: {
        name: pinAName,
        estimatedAqi: evalA.estimatedAqi,
        rangeLow: evalA.rangeLow,
        rangeHigh: evalA.rangeHigh,
        nearestDistanceKm: evalA.nearestDistanceKm,
        nearestAgeHours: evalA.nearestAgeHours,
        confidencePct: evalA.confidencePct,
        tier: evalA.tier,
        projectedAvgAqi: slotEvalA?.projectedAverageAqi,
        projectedPeakAqi: slotEvalA?.projectedPeakAqi,
        historicalAvgAqi: slotEvalA?.historicalAverageAqi,
      },
      pinB: {
        name: pinBName,
        estimatedAqi: evalB.estimatedAqi,
        rangeLow: evalB.rangeLow,
        rangeHigh: evalB.rangeHigh,
        nearestDistanceKm: evalB.nearestDistanceKm,
        nearestAgeHours: evalB.nearestAgeHours,
        confidencePct: evalB.confidencePct,
        tier: evalB.tier,
        projectedAvgAqi: slotEvalB?.projectedAverageAqi,
        projectedPeakAqi: slotEvalB?.projectedPeakAqi,
        historicalAvgAqi: slotEvalB?.historicalAverageAqi,
      },
      timeMode,
      windowLabel:
        timeMode === 'slot'
          ? `${formatHourAmPm(startHour)} – ${formatHourAmPm(endHour)}`
          : 'Right Now',
      winnerId: verdict.winnerId === 'pin-a' || verdict.winnerId === 'pin-b' ? verdict.winnerId : null,
      verdictHeadline: verdict.headline,
      internalCoords: { aLat: pinA.lat, aLng: pinA.lng, bLat: pinB.lat, bLng: pinB.lng },
    });
  }, [endHour, evalA, evalB, pinA.lat, pinA.lng, pinAName, pinB.lat, pinB.lng, pinBName, setTwoPinComparison, slotEvalA, slotEvalB, startHour, timeMode, verdict.headline, verdict.winnerId]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [pinA.lat, pinA.lng],
      zoom: 12,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    const overlays = L.layerGroup().addTo(map);
    overlayGroupRef.current = overlays;

    const markerA = L.marker([pinA.lat, pinA.lng], {
      draggable: true,
      icon: createPinDivIcon('A', isDark),
      zIndexOffset: 600,
    }).addTo(map);

    const markerB = L.marker([pinB.lat, pinB.lng], {
      draggable: true,
      icon: createPinDivIcon('B', isDark),
      zIndexOffset: 550,
    }).addTo(map);

    markerA.on('dragend', () => {
      const pos = markerA.getLatLng();
      handleMovePinRef.current('A', { lat: pos.lat, lng: pos.lng });
    });

    markerB.on('dragend', () => {
      const pos = markerB.getLatLng();
      handleMovePinRef.current('B', { lat: pos.lat, lng: pos.lng });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      handleMovePinRef.current(activePinRef.current, {
        lat: e.latlng.lat,
        lng: e.latlng.lng,
      });
    });

    markerARef.current = markerA;
    markerBRef.current = markerB;
    mapRef.current = map;

    map.fitBounds(L.latLngBounds([pinA.lat, pinA.lng], [pinB.lat, pinB.lng]), {
      padding: [65, 65],
      maxZoom: 13,
    });

    return () => {
      if (refetchTimerRef.current) {
        window.clearTimeout(refetchTimerRef.current);
      }
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      markerARef.current = null;
      markerBRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tile layer & Pin icons on theme change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    tileLayerRef.current = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      },
    ).addTo(map);

    markerARef.current?.setIcon(createPinDivIcon('A', isDark));
    markerBRef.current?.setIcon(createPinDivIcon('B', isDark));
  }, [isDark]);

  // Update markers, stations, 4 km coverage circles, and connector lines
  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlayGroupRef.current;
    const markerA = markerARef.current;
    const markerB = markerBRef.current;
    if (!map || !overlays || !markerA || !markerB) return;

    markerA.setLatLng([pinA.lat, pinA.lng]);
    markerB.setLatLng([pinB.lat, pinB.lng]);

    markerA.unbindTooltip();
    markerA.bindTooltip(
      `<strong>Location A</strong> · ${escapeHtml(pinAName)}`,
      { direction: 'top', offset: [0, -34] },
    );

    markerB.unbindTooltip();
    markerB.bindTooltip(
      `<strong>Location B</strong> · ${escapeHtml(pinBName)}`,
      { direction: 'top', offset: [0, -34] },
    );

    overlays.clearLayers();

    for (const st of stations) {
      const distMin = Math.min(
        haversineKm(pinA, st.location),
        haversineKm(pinB, st.location),
      );
      if (distMin > 25) continue;

      const ageHours = Math.max(0, (nowMs - st.timestampMs) / 3_600_000);
      const isLive = ageHours <= 1.5;
      const palette = getIndiaNaqiPalette(st.aqi, isDark);

      if (isLive) {
        L.circle([st.location.lat, st.location.lng], {
          radius: MODEL_CONFIG.L_S_KM * 1000,
          color: palette.barColor,
          weight: 1,
          opacity: 0.28,
          fillColor: palette.barColor,
          fillOpacity: isDark ? 0.09 : 0.05,
          interactive: false,
        }).addTo(overlays);
      }

      const dot = L.circleMarker([st.location.lat, st.location.lng], {
        radius: isLive ? 7 : 6,
        color: isDark ? '#0F172A' : '#FFFFFF',
        weight: 2,
        fillColor: isLive ? palette.barColor : '#94A3B8',
        fillOpacity: isLive ? 0.95 : 0.55,
      }).addTo(overlays);

      dot.bindPopup(
        `<div style="font-family:Inter,system-ui,sans-serif;min-width:155px;line-height:1.4;">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${escapeHtml(st.name)}</div>
          <div style="font-size:12px;">Raw AQI: <strong>${Math.round(st.aqi)}</strong> (${escapeHtml(palette.label)})</div>
          <div style="font-size:11px;opacity:0.75;margin-top:2px;">Updated ${escapeHtml(formatAge(ageHours))}</div>
        </div>`,
      );
    }

    const drawConnector = (
      pinCoords: Coordinates,
      evaluation: LocationEvaluation | undefined,
      solidColor: string,
    ) => {
      if (!evaluation) return;
      const dom = findDominantStation(pinCoords, stations, nowMs);
      if (!dom) return;

      const verified = evaluation.tier === 'VERIFIED';
      L.polyline(
        [
          [pinCoords.lat, pinCoords.lng],
          [dom.location.lat, dom.location.lng],
        ],
        verified
          ? {
              color: solidColor,
              weight: 3,
              opacity: 0.85,
              interactive: false,
            }
          : {
              color: isDark ? '#FBBF24' : '#B45309',
              weight: 2.5,
              opacity: 0.72,
              dashArray: '6 8',
              interactive: false,
            },
      ).addTo(overlays);
    };

    drawConnector(pinA, evalA, '#2563EB');
    drawConnector(pinB, evalB, '#6D28D9');
  }, [evalA, evalB, isDark, nowMs, pinA, pinAName, pinB, pinBName, stations]);

  return (
    <section
      id="two-pin-comparison"
      aria-labelledby="two-pin-heading"
      className="space-y-5"
    >
      {/* Clean Flush Header matching ExploreMapSection */}
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
          <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Compare Any Two Locations</span>
        </div>
        <h2
          id="two-pin-heading"
          className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]"
        >
          Where is the air cleaner &amp; more reliable?
        </h2>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Enter addresses or drag pins on the map, then pick your outdoor hours on the left to compare cleanliness and sensor trust.
        </p>
      </div>

      {/* Address Search + Left-Aligned Time Slot Selector + Plain Verdict Card */}
      <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-[var(--card-shadow)] space-y-4">
        {/* Address Inputs for Location A and Location B */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <AddressSearchField
            letter="A"
            label="Location A Address"
            placeholder="Enter address, park, campus, or city for A..."
            onSelectAddress={(coords, label) => handleSelectAddress('A', coords, label)}
          />
          <AddressSearchField
            letter="B"
            label="Location B Address"
            placeholder="Enter address, park, campus, or city for B..."
            onSelectAddress={(coords, label) => handleSelectAddress('B', coords, label)}
          />
        </div>

        {/* Time Window anchored cleanly on the left side */}
        <div className="flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center justify-start gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] mr-1">
              <Clock className="w-3.5 h-3.5 text-[var(--accent)]" aria-hidden="true" />
              Time Window
            </span>
            {TIME_PRESETS.map((preset) => {
              const selected =
                preset.mode === 'now'
                  ? timeMode === 'now'
                  : timeMode === 'slot' &&
                    startHour === preset.startHour &&
                    endHour === preset.endHour;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePickPreset(preset)}
                  aria-pressed={selected}
                  className="rounded-[10px] border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor: selected ? 'var(--accent)' : 'var(--bg-surface-alt)',
                    color: selected ? 'var(--accent-ink)' : 'var(--text-primary)',
                    borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  {preset.label}
                </button>
              );
            })}

            <div className="flex flex-wrap items-center gap-2 text-xs pl-0 sm:pl-2">
              <label htmlFor="caw-slot-start" className="font-semibold text-[var(--text-secondary)]">
                From
              </label>
              <select
                id="caw-slot-start"
                value={startHour}
                onChange={(e) => handleStartHourChange(Number(e.target.value))}
                className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                {START_HOURS.map((h) => (
                  <option key={h} value={h}>
                    {formatHourAmPm(h)}
                  </option>
                ))}
              </select>

              <label htmlFor="caw-slot-end" className="font-semibold text-[var(--text-secondary)]">
                to
              </label>
              <select
                id="caw-slot-end"
                value={endHour}
                onChange={(e) => handleEndHourChange(Number(e.target.value))}
                className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                {END_HOURS.filter((h) => h > startHour).map((h) => (
                  <option key={h} value={h}>
                    {formatHourAmPm(h)}
                  </option>
                ))}
              </select>

              {timeMode === 'slot' && (
                <span className="rounded-full bg-[var(--accent-soft)] border border-[var(--accent-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                  {endHour - startHour} hr slot
                </span>
              )}
            </div>
          </div>
        </div>

        {isLoading && (
          <p role="status" className="text-xs font-medium text-[var(--text-muted)]">
            Checking nearby stations and historical records...
          </p>
        )}

        {statusMessage && (
          <p role="status" className="text-xs font-medium text-[var(--text-secondary)]">
            {statusMessage}
          </p>
        )}
      </div>

      {/* Asymmetric Map (left 8 cols matching ExploreMapSection) + Pin Controls Panel (right 4 cols) */}
      <div className="grid min-w-0 gap-5 lg:grid-cols-12 lg:gap-6">
        <div className="min-w-0 overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 shadow-[var(--card-shadow)] sm:p-3 lg:col-span-8">
          <div className="relative overflow-hidden rounded-[14px]">
            <div
              ref={mapContainerRef}
              aria-label="Interactive air quality comparison map for Location A and Location B"
              className={`h-64 w-full z-0 sm:h-[400px] ${isDark ? '' : 'caw-calm-map'}`}
            />

            {/* Compact Visual Legend Bottom-Left */}
            <div
              className="pointer-events-none absolute bottom-3 left-3 z-[440] hidden sm:flex flex-wrap items-center gap-3 rounded-[10px] border border-[var(--border-subtle)] px-3 py-1.5 text-[11px] font-medium text-[var(--text-primary)] shadow"
              style={{
                backgroundColor: isDark ? 'rgba(23, 43, 58, 0.92)' : 'rgba(255, 255, 255, 0.94)',
              }}
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-0.5 bg-[#2563EB] inline-block" aria-hidden="true" />
                Live sensor link
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-5 h-0.5 border-t-2 border-dashed inline-block"
                  style={{ borderColor: isDark ? '#FBBF24' : '#B45309' }}
                  aria-hidden="true"
                />
                Distant / old sensor
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-full border border-[#16A34A] bg-[#16A34A]/20 inline-block"
                  aria-hidden="true"
                />
                4 km reliable zone
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls & Pin Summary Panel */}
        <aside className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-5 lg:col-span-4">
          <div className="space-y-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Pin &amp; Map Controls
            </div>

            {/* Pin Selection Buttons on Right */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setActivePin('A')}
                aria-pressed={activePin === 'A'}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: activePin === 'A' ? '#2563EB' : 'var(--bg-surface-alt)',
                  color: activePin === 'A' ? '#FFFFFF' : 'var(--text-primary)',
                  borderColor: activePin === 'A' ? '#2563EB' : 'var(--border-subtle)',
                }}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    className="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: activePin === 'A' ? 'rgba(255,255,255,0.22)' : '#2563EB',
                      color: '#FFFFFF',
                    }}
                  >
                    A
                  </span>
                  <span className="truncate">Move Pin A</span>
                </span>
                <span className="text-[11px] opacity-85 tabular-nums shrink-0">
                  {activePin === 'A' ? 'Active' : 'Click to tap'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActivePin('B')}
                aria-pressed={activePin === 'B'}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 rounded-[12px] border px-3.5 py-2 text-xs font-semibold transition"
                style={{
                  backgroundColor: activePin === 'B' ? '#6D28D9' : 'var(--bg-surface-alt)',
                  color: activePin === 'B' ? '#FFFFFF' : 'var(--text-primary)',
                  borderColor: activePin === 'B' ? '#6D28D9' : 'var(--border-subtle)',
                }}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span
                    className="w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: activePin === 'B' ? 'rgba(255,255,255,0.22)' : '#6D28D9',
                      color: '#FFFFFF',
                    }}
                  >
                    B
                  </span>
                  <span className="truncate">Move Pin B</span>
                </span>
                <span className="text-[11px] opacity-85 tabular-nums shrink-0">
                  {activePin === 'B' ? 'Active' : 'Click to tap'}
                </span>
              </button>
            </div>

            {/* GPS Control (My Location) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={handleUseMyLocation}
                className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <LocateFixed className="w-4 h-4 text-[var(--accent)] shrink-0" aria-hidden="true" />
                <span>Use My Location for Pin A</span>
              </button>
            </div>

            {/* Active Pin Sensor Distance Summary (no raw coordinates) */}
            <dl className="space-y-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-secondary)] font-medium truncate">
                  A · {pinAName}
                </dt>
                <dd className="font-semibold text-[var(--text-primary)] shrink-0">
                  {evalA && Number.isFinite(evalA.nearestDistanceKm)
                    ? formatDistance(evalA.nearestDistanceKm)
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--text-secondary)] font-medium truncate">
                  B · {pinBName}
                </dt>
                <dd className="font-semibold text-[var(--text-primary)] shrink-0">
                  {evalB && Number.isFinite(evalB.nearestDistanceKm)
                    ? formatDistance(evalB.nearestDistanceKm)
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      {/* Side-by-Side Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <PinComparisonCard
          letter="A"
          areaName={pinAName}
          evaluation={evalA}
          slotEvaluation={slotEvalA}
          timeMode={timeMode}
          isWinner={verdict.winnerId === 'pin-a'}
          isActivePlacement={activePin === 'A'}
          isDark={isDark}
          onSelectPlacement={() => setActivePin('A')}
          onPickSlot={(s, e) => {
            setTimeMode('slot');
            setStartHour(s);
            setEndHour(e);
          }}
        />

        <PinComparisonCard
          letter="B"
          areaName={pinBName}
          evaluation={evalB}
          slotEvaluation={slotEvalB}
          timeMode={timeMode}
          isWinner={verdict.winnerId === 'pin-b'}
          isActivePlacement={activePin === 'B'}
          isDark={isDark}
          onSelectPlacement={() => setActivePin('B')}
          onPickSlot={(s, e) => {
            setTimeMode('slot');
            setStartHour(s);
            setEndHour(e);
          }}
        />
      </div>

      {/* Collapsible Details Drawer */}
      <div>
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          aria-expanded={detailsOpen}
          className="inline-flex items-center gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-sm transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{detailsOpen ? 'Hide sensor details' : 'See sensor & calculation details'}</span>
          {detailsOpen ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {detailsOpen && (
          <div className="mt-3 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--card-shadow)] space-y-4 text-xs sm:text-sm">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div>
                <h4 className="font-bold text-[var(--text-primary)]">Comparison Preference</h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Safety Mode prevents an outdated low reading from beating a verified nearby station.
                </p>
              </div>
              <div className="inline-flex rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-1 self-start">
                <button
                  type="button"
                  onClick={() => setSafetyMode('protective')}
                  aria-pressed={safetyMode === 'protective'}
                  className="px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      safetyMode === 'protective' ? 'var(--accent)' : 'transparent',
                    color:
                      safetyMode === 'protective'
                        ? 'var(--accent-ink)'
                        : 'var(--text-secondary)',
                  }}
                >
                  Safety Mode (Recommended)
                </button>
                <button
                  type="button"
                  onClick={() => setSafetyMode('average')}
                  aria-pressed={safetyMode === 'average'}
                  className="px-3 py-1.5 rounded-[9px] text-xs font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      safetyMode === 'average' ? 'var(--text-primary)' : 'transparent',
                    color:
                      safetyMode === 'average'
                        ? 'var(--bg-surface)'
                        : 'var(--text-secondary)',
                  }}
                >
                  Raw Estimate Only
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { label: 'Location A', name: pinAName, ev: evalA, sl: slotEvalA },
                { label: 'Location B', name: pinBName, ev: evalB, sl: slotEvalB },
              ].map(({ label, name, ev, sl }) => (
                <div
                  key={label}
                  className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-4"
                >
                  <div className="font-bold text-sm text-[var(--text-primary)] mb-1.5">
                    {label}: {name}
                  </div>
                  {!ev || !Number.isFinite(ev.estimatedAqi) ? (
                    <p className="text-xs text-[var(--text-secondary)]">
                      No stations available within 15 km.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      <li>
                        <strong className="text-[var(--text-primary)]">Nearest station:</strong>{' '}
                        {ev.nearestStationName} ({formatDistance(ev.nearestDistanceKm)}, updated{' '}
                        {formatAge(ev.nearestAgeHours)})
                      </li>
                      <li>
                        <strong className="text-[var(--text-primary)]">Stations combined:</strong>{' '}
                        {ev.stationsUsed} within 15 km · Reliability: {ev.confidencePct}% (Right Now)
                      </li>
                      <li>
                        <strong className="text-[var(--text-primary)]">Analysis note:</strong>{' '}
                        {timeMode === 'slot' && sl ? sl.summary : ev.advisory}
                      </li>
                    </ul>
                  )}
                </div>
              ))}
            </div>

            {bundle?.usedCachedStations && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Using cached station snapshot while live network reconnects.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default LocationUncertaintyComparison;
