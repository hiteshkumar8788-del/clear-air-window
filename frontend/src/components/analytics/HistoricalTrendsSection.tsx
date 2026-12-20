import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { fetchHistory } from '../../services/apiClient';
import type { HistoricalTrendsData, LocationPoint } from '../../types/api';
import { formatDayTag, formatShortHour } from '../../utils/formatters';
import { ErrorBanner, LoadingSkeleton } from '../StatusStates';

type HistoryRangeDays = 1 | 7 | 30;

interface HistoricalTrendsSectionProps {
  location: LocationPoint;
  showHourlyDetail?: boolean;
}

export function HistoricalTrendsSection({
  location,
  showHourlyDetail = false,
}: HistoricalTrendsSectionProps) {
  const [days, setDays] = useState<HistoryRangeDays>(7);
  const [history, setHistory] = useState<HistoricalTrendsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(rangeDays: HistoryRangeDays) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHistory(location.lat, location.lon, location.name, rangeDays);
      setHistory(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load historical data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(days);
  }, [location.lat, location.lon, location.name, days]);

  const dailyPoints = history?.daily_averages ?? [];
  const validAvgValues = dailyPoints
    .map((d) => d.avg_pm25)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const minDayAvg = validAvgValues.length ? Math.min(...validAvgValues) : null;
  const maxDayAvg = validAvgValues.length ? Math.max(...validAvgValues) : null;

  const chartData =
    days === 1 && history
      ? history.hourly.slice(-24).map((pt) => ({
          label: formatShortHour(pt.time),
          avg_pm25: pt.pm2_5,
        }))
      : dailyPoints.map((d) => ({
          label: formatDayTag(`${d.date}T00:00`),
          avg_pm25: d.avg_pm25,
          max_pm25: d.max_pm25,
        }));

  return (
    <section aria-label="Historical pollution analytics" className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Understand your air quality trends.
          </h2>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {history
              ? history.comparison_note
              : 'Past air-quality estimates separated cleanly from future forecasts.'}
          </p>
        </div>

        <div
          className="grid w-full grid-cols-3 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs sm:inline-flex sm:w-auto sm:self-start"
          role="group"
          aria-label="Historical time window"
        >
          {(
            [
              { days: 1, label: '24 hours' },
              { days: 7, label: '7 days' },
              { days: 30, label: '30 days' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => setDays(opt.days)}
              className={`min-h-[38px] rounded-[8px] px-3 py-1.5 font-medium transition sm:min-h-0 ${
                days === opt.days
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading && !history && <LoadingSkeleton />}
      {!loading && error && !history && <ErrorBanner message={error} onRetry={() => void load(days)} />}

      {history && (
        <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6">
          <div className="mb-4 flex flex-col gap-3 border-b border-[var(--border-subtle)] pb-4 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:gap-6">
              <span>
                Period Avg PM2.5:{' '}
                <strong className="tabular-nums block text-[var(--text-primary)] sm:inline">
                  {history.overall_avg_pm25 !== null ? `${history.overall_avg_pm25} µg/m³` : 'N/A'}
                </strong>
              </span>
              <span>
                Daily Min / Max:{' '}
                <strong className="tabular-nums block text-[var(--text-primary)] sm:inline">
                  {minDayAvg !== null && maxDayAvg !== null
                    ? `${minDayAvg.toFixed(1)} – ${maxDayAvg.toFixed(1)} µg/m³`
                    : 'N/A'}
                </strong>
              </span>
              <span>
                Trend:{' '}
                <strong className="text-[var(--accent)]">{history.weekly_trend}</strong>
              </span>
            </div>

            <span className="self-start rounded-full bg-[var(--bg-surface-alt)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              Historical Model Estimate (Open-Meteo)
            </span>
          </div>

          <div className="h-56 w-full sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                  dataKey="label"
                  minTickGap={16}
                  tick={{ fontSize: 10, fill: 'var(--chart-axis)' }}
                />
                <YAxis tick={{ fontSize: 10, fill: 'var(--chart-axis)' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--chart-tooltip-bg)',
                    borderColor: 'var(--chart-tooltip-border)',
                    color: 'var(--text-primary)',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="avg_pm25"
                  name={days === 1 ? 'Hourly PM2.5 (µg/m³)' : 'Daily Avg PM2.5 (µg/m³)'}
                  fill="#0f766e"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {showHourlyDetail && dailyPoints.length > 0 && (
            <>
              <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:hidden">
                {dailyPoints.map((row) => (
                  <div
                    key={`m-${row.date}`}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-3 text-xs"
                  >
                    <p className="font-semibold text-[var(--text-primary)]">
                      {formatDayTag(`${row.date}T00:00`)}
                    </p>
                    <p className="tabular-nums mt-1 font-bold text-[var(--accent)]">
                      Avg {row.avg_pm25 !== null ? `${row.avg_pm25.toFixed(1)}` : 'N/A'} µg/m³
                    </p>
                    <p className="tabular-nums text-[11px] text-[var(--text-secondary)]">
                      Max {row.max_pm25 !== null ? row.max_pm25.toFixed(1) : 'N/A'} · PM10{' '}
                      {row.avg_pm10 !== null ? row.avg_pm10.toFixed(0) : 'N/A'}
                    </p>
                  </div>
                ))}
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-label="Daily historical averages"
                className="mt-6 hidden overflow-x-auto border-t border-[var(--border-subtle)] pt-4 sm:block"
              >
                <table className="w-full border-collapse text-left text-xs sm:text-sm">
                  <caption className="sr-only">Daily historical PM2.5 and PM10 model averages</caption>
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th scope="col" className="py-2 pr-4">Date</th>
                      <th scope="col" className="py-2 pr-4">Avg PM2.5</th>
                      <th scope="col" className="py-2 pr-4">Max PM2.5</th>
                      <th scope="col" className="py-2">Avg PM10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {dailyPoints.map((row) => (
                      <tr key={row.date}>
                        <th scope="row" className="whitespace-nowrap py-2.5 pr-4 font-medium text-[var(--text-primary)]">
                          {formatDayTag(`${row.date}T00:00`)}
                        </th>
                        <td className="tabular-nums whitespace-nowrap py-2.5 pr-4 text-[var(--text-primary)]">
                          {row.avg_pm25 !== null ? `${row.avg_pm25.toFixed(1)} µg/m³` : 'N/A'}
                        </td>
                        <td className="tabular-nums whitespace-nowrap py-2.5 pr-4 text-[var(--text-secondary)]">
                          {row.max_pm25 !== null ? `${row.max_pm25.toFixed(1)} µg/m³` : 'N/A'}
                        </td>
                        <td className="tabular-nums whitespace-nowrap py-2.5 text-[var(--text-secondary)]">
                          {row.avg_pm10 !== null ? `${row.avg_pm10.toFixed(1)} µg/m³` : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
