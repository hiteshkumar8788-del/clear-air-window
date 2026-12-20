import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchCityComparisons } from '../../services/apiClient';
import type { CityComparisonItem, LocationPoint } from '../../types/api';
import { type AppTheme, getAqiBadgeStyle } from '../../utils/aqiLabels';
import { formatTimestampReadable } from '../../utils/formatters';
import { ErrorBanner, LoadingSkeleton } from '../StatusStates';

const BENCHMARK_CITIES: LocationPoint[] = [
  { name: 'Gorakhpur', admin1: 'Uttar Pradesh', country: 'India', lat: 26.7606, lon: 83.3732 },
  { name: 'Lucknow', admin1: 'Uttar Pradesh', country: 'India', lat: 26.8467, lon: 80.9462 },
  { name: 'New Delhi', admin1: 'Delhi', country: 'India', lat: 28.6139, lon: 77.209 },
  { name: 'Kolkata', admin1: 'West Bengal', country: 'India', lat: 22.5726, lon: 88.3639 },
  { name: 'Bengaluru', admin1: 'Karnataka', country: 'India', lat: 12.9716, lon: 77.5946 },
];

interface CityComparisonSectionProps {
  currentLocation: LocationPoint;
  theme: AppTheme;
  onSelectLocation: (loc: LocationPoint) => void;
}

export function CityComparisonSection({
  currentLocation,
  theme,
  onSelectLocation,
}: CityComparisonSectionProps) {
  const [comparisons, setComparisons] = useState<CityComparisonItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadComparison() {
    setLoading(true);
    setError(null);
    try {
      const targets: LocationPoint[] = [currentLocation];
      for (const city of BENCHMARK_CITIES) {
        if (
          targets.length < 5 &&
          !targets.some(
            (t) => t.lat.toFixed(2) === city.lat.toFixed(2) && t.lon.toFixed(2) === city.lon.toFixed(2)
          )
        ) {
          targets.push(city);
        }
      }
      const res = await fetchCityComparisons(targets);
      setComparisons(res.data.comparisons);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to compare cities.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadComparison();
  }, [currentLocation.lat, currentLocation.lon, currentLocation.name]);

  return (
    <section aria-label="City comparison" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="city-compare-heading" className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Compare air quality across cities.
          </h2>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Consistent US EPA AQI scale across Indian cities (Open-Meteo Model).
          </p>
        </div>
      </div>

      {loading && comparisons.length === 0 && <LoadingSkeleton />}
      {!loading && error && comparisons.length === 0 && (
        <ErrorBanner message={error} onRetry={() => void loadComparison()} />
      )}

      {comparisons.length > 0 && (
        <>
          {/* Mobile Phone Card Layout (no cramped horizontal scrolling) */}
          <div className="grid gap-3 md:hidden">
            {comparisons.map((city) => {
              const badge = getAqiBadgeStyle(city.current.us_aqi_category.level, theme);
              const isActive =
                city.lat.toFixed(2) === currentLocation.lat.toFixed(2) &&
                city.lon.toFixed(2) === currentLocation.lon.toFixed(2);
              const slug = encodeURIComponent(city.name.toLowerCase().replace(/\s+/g, '-'));

              return (
                <article
                  key={`mobile-${city.name}-${city.lat}`}
                  style={isActive ? { backgroundColor: 'var(--row-highlight)' } : undefined}
                  className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to={`/city/${slug}`}
                        className="text-base font-bold text-[var(--text-primary)] hover:text-[var(--accent)] hover:underline"
                      >
                        {city.name}
                      </Link>
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.bg} ${badge.border} ${badge.text}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} aria-hidden="true" />
                          {city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A'} ·{' '}
                          {city.current.us_aqi_category.label}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isActive}
                      onClick={() =>
                        onSelectLocation({
                          name: city.name,
                          country: 'India',
                          lat: city.lat,
                          lon: city.lon,
                          timezone: city.timezone,
                        })
                      }
                      className="min-h-[40px] shrink-0 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)] disabled:opacity-50"
                    >
                      {isActive ? 'Current' : 'Select'}
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <div>
                      <span className="text-[var(--text-muted)]">PM2.5</span>
                      <p className="tabular-nums font-semibold text-[var(--text-primary)]">
                        {city.current.pm2_5 !== null ? `${city.current.pm2_5.toFixed(1)} µg/m³` : 'N/A'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">PM10</span>
                      <p className="tabular-nums font-semibold text-[var(--text-secondary)]">
                        {city.current.pm10 !== null ? `${city.current.pm10.toFixed(1)} µg/m³` : 'N/A'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)]">Trend</span>
                      <p className="font-semibold text-[var(--text-secondary)]">{city.trend}</p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Comparison Table */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="city-compare-heading"
            className="hidden overflow-x-auto rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6 md:block"
          >
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <caption className="sr-only">
                Side-by-side comparison of US AQI, PM2.5, PM10, and forecast trend across Indian cities
              </caption>
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th scope="col" className="py-3 pr-4">City</th>
                  <th scope="col" className="py-3 pr-4">US AQI</th>
                  <th scope="col" className="py-3 pr-4">PM2.5</th>
                  <th scope="col" className="py-3 pr-4">PM10</th>
                  <th scope="col" className="py-3 pr-4">Trend</th>
                  <th scope="col" className="py-3 pr-4">Updated</th>
                  <th scope="col" className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {comparisons.map((city) => {
                  const badge = getAqiBadgeStyle(city.current.us_aqi_category.level, theme);
                  const isActive =
                    city.lat.toFixed(2) === currentLocation.lat.toFixed(2) &&
                    city.lon.toFixed(2) === currentLocation.lon.toFixed(2);
                  const slug = encodeURIComponent(city.name.toLowerCase().replace(/\s+/g, '-'));

                  return (
                    <tr
                      key={`${city.name}-${city.lat}`}
                      style={isActive ? { backgroundColor: 'var(--row-highlight)' } : undefined}
                    >
                      <th scope="row" className="py-3.5 pr-4 font-semibold text-[var(--text-primary)]">
                        <Link to={`/city/${slug}`} className="hover:text-[var(--accent)] hover:underline">
                          {city.name}
                        </Link>
                      </th>
                      <td className="py-3.5 pr-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.bg} ${badge.border} ${badge.text}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} aria-hidden="true" />
                          {city.current.us_aqi !== null ? Math.round(city.current.us_aqi) : 'N/A'} ·{' '}
                          {city.current.us_aqi_category.label}
                        </span>
                      </td>
                      <td className="tabular-nums py-3.5 pr-4 font-semibold text-[var(--text-primary)]">
                        {city.current.pm2_5 !== null ? `${city.current.pm2_5.toFixed(1)} µg/m³` : 'N/A'}
                      </td>
                      <td className="tabular-nums py-3.5 pr-4 text-[var(--text-secondary)]">
                        {city.current.pm10 !== null ? `${city.current.pm10.toFixed(1)} µg/m³` : 'N/A'}
                      </td>
                      <td className="py-3.5 pr-4 text-[var(--text-secondary)]">{city.trend}</td>
                      <td className="py-3.5 pr-4 text-xs text-[var(--text-muted)]">
                        {formatTimestampReadable(city.fetched_at)}
                      </td>
                      <td className="py-3.5 text-right">
                        <button
                          type="button"
                          disabled={isActive}
                          onClick={() =>
                            onSelectLocation({
                              name: city.name,
                              country: 'India',
                              lat: city.lat,
                              lon: city.lon,
                              timezone: city.timezone,
                            })
                          }
                          className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)] disabled:opacity-50"
                        >
                          {isActive ? 'Current' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
