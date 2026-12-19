import { useEffect, useId, useState } from 'react';
import { Bookmark, MapPin, Navigation, Search, X } from 'lucide-react';
import { useAppContext } from '../../contexts/AppContext';
import { reverseLookupLocation, searchCities } from '../../services/apiClient';
import { findNearestFallbackLocation } from '../../services/staticFallback';
import type { LocationPoint } from '../../types/api';
import { formatTimestampReadable } from '../../utils/formatters';

export function LocationHeader() {
  const {
    selectedLocation,
    setSelectedLocation,
    savedLocations,
    saveLocation,
    removeLocation,
    meta,
  } = useAppContext();

  const searchId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationPoint[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoMessage, setGeoMessage] = useState<string | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const items = await searchCities(trimmed, undefined, 'ALL');
        setResults(items);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Could not search cities');
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [query]);

  async function handleSearchSubmit(e?: React.FormEvent) {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    if (results.length > 0 && results[0]) {
      setSelectedLocation(results[0]);
      setQuery('');
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const items = await searchCities(trimmed, undefined, 'ALL');
      if (items[0]) {
        setSelectedLocation(items[0]);
        setQuery('');
        setResults([]);
      } else {
        setResults([]);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not search cities');
    } finally {
      setSearching(false);
    }
  }

  function handleDetectLocation() {
    if (!('geolocation' in navigator)) {
      setGeoMessage('Browser geolocation is unavailable. Use the search bar instead.');
      return;
    }

    setGeoLoading(true);
    setGeoMessage(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        try {
          const resolved = await reverseLookupLocation(lat, lon);
          setSelectedLocation(resolved);
          setGeoMessage(`Detected location: ${resolved.name}`);
        } catch {
          const nearest = findNearestFallbackLocation(lat, lon, 250);
          setSelectedLocation(
            nearest
              ? {
                  name: nearest.name,
                  admin1: nearest.admin1,
                  country: nearest.country,
                  lat,
                  lon,
                  timezone: nearest.timezone,
                }
              : {
                  name: `Location (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
                  country: 'India',
                  lat,
                  lon,
                }
          );
        } finally {
          setGeoLoading(false);
        }
      },
      (err) => {
        setGeoLoading(false);
        setGeoMessage(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission declined — search for your city manually.'
            : 'Unable to read GPS location. Search manually instead.'
        );
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  const isAlreadySaved = savedLocations.some(
    (loc) =>
      loc.lat.toFixed(2) === selectedLocation.lat.toFixed(2) &&
      loc.lon.toFixed(2) === selectedLocation.lon.toFixed(2)
  );

  const fullPlace = [selectedLocation.name, selectedLocation.admin1, selectedLocation.country || 'India']
    .filter(Boolean)
    .join(', ');

  return (
    <section
      aria-label="Selected location"
      className="space-y-4 py-1"
    >
      <div className="flex min-w-0 flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
            <MapPin className="h-4 w-4" aria-hidden="true" />
            <span>Selected Location</span>
            {meta && (
              <span className="text-[var(--text-muted)]">
                · Updated {formatTimestampReadable(meta.fetched_at)}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-[var(--text-primary)] sm:text-3xl lg:text-4xl">
            {fullPlace}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Air quality and environmental conditions around your selected location.
          </p>
        </div>

        <div className="flex min-w-0 w-full flex-col gap-2.5 sm:flex-row sm:items-center lg:w-[480px] lg:shrink-0">
          <form onSubmit={(e) => void handleSearchSubmit(e)} className="relative flex-1">
            <label htmlFor={searchId} className="sr-only">
              Search any city, town, or area
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id={searchId}
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city (e.g. Bargadwa, Delhi)..."
              className="h-11 w-full rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-10 text-base text-[var(--text-primary)] shadow-[var(--card-shadow)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            {(searching || searchError || results.length > 0 || query.trim().length >= 2) && (
              <div className="absolute left-0 right-0 z-30 mt-1.5 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl sm:max-h-64">
                {searching && (
                  <div className="px-4 py-3 text-xs text-[var(--text-secondary)]">Searching locations...</div>
                )}
                {searchError && (
                  <div className="px-4 py-3 text-xs text-[var(--high-text)]">{searchError}</div>
                )}
                {!searching && !searchError && results.length === 0 && query.trim().length >= 2 && (
                  <div className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                    No places found matching &ldquo;{query.trim().replace(/\b\w/g, (c) => c.toUpperCase())}&rdquo;.
                  </div>
                )}
                {results.map((item) => (
                  <button
                    key={`${item.name}-${item.lat}-${item.lon}`}
                    type="button"
                    onClick={() => {
                      setSelectedLocation(item);
                      setQuery('');
                      setResults([]);
                    }}
                    className="flex w-full items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 text-left text-sm last:border-b-0 hover:bg-[var(--bg-surface-alt)]"
                  >
                    <div>
                      <span className="font-medium text-[var(--text-primary)]">{item.name}</span>
                      {(item.admin1 || item.country) && (
                        <span className="ml-2 text-xs text-[var(--text-secondary)]">
                          {[item.admin1, item.country].filter(Boolean).join(', ')}
                        </span>
                      )}
                    </div>
                    <span className="tabular-nums text-xs text-[var(--text-muted)]">
                      {item.lat.toFixed(2)}, {item.lon.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </form>

          <button
            type="button"
            onClick={handleDetectLocation}
            disabled={geoLoading}
            className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--card-shadow)] transition hover:bg-[var(--bg-surface-alt)] disabled:opacity-50 sm:w-auto"
          >
            <Navigation className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            {geoLoading ? 'Detecting...' : 'Detect location'}
          </button>
        </div>
      </div>

      {/* Quick Saved Locations Row */}
      <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
        <span className="shrink-0 text-xs text-[var(--text-muted)]">Quick switch:</span>
        {savedLocations.map((loc) => {
          const isSelected =
            loc.lat.toFixed(2) === selectedLocation.lat.toFixed(2) &&
            loc.lon.toFixed(2) === selectedLocation.lon.toFixed(2);
          return (
            <div
              key={loc.id}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3.5 py-1.5 text-xs shadow-sm transition ${
                isSelected
                  ? 'border-[var(--accent)] bg-[var(--accent)] font-semibold text-[var(--accent-ink)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-alt)] hover:text-[var(--text-primary)]'
              }`}
            >
              <button type="button" onClick={() => setSelectedLocation(loc)} className="whitespace-nowrap">
                {loc.name}
              </button>
              {savedLocations.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeLocation(loc.id)}
                  aria-label={`Remove ${loc.name}`}
                  className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full opacity-75 hover:opacity-100"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        {!isAlreadySaved && (
          <button
            type="button"
            onClick={() => saveLocation(selectedLocation, 'Favourite')}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent)]"
          >
            <Bookmark className="h-3 w-3" aria-hidden="true" />
            Save {selectedLocation.name}
          </button>
        )}
      </div>

      {geoMessage && (
        <p className="text-xs text-[var(--text-secondary)]" role="status">
          {geoMessage}
        </p>
      )}
    </section>
  );
}
