import { motion } from 'framer-motion';
import { Clock, Sparkles, Wind } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ApiMeta, HourlyForecastPoint, RecommendationsResponseData } from '../../types/api';
import { formatDayTag, formatMetric, formatShortHour, formatTimestampReadable, formatWindowRange } from '../../utils/formatters';
import { EmptyState } from '../StatusStates';

interface BestWindowSectionProps {
  data: RecommendationsResponseData | null;
  hourly: HourlyForecastPoint[];
  meta: ApiMeta | null;
  duration: 1 | 2 | 3;
  onDurationChange: (d: 1 | 2 | 3) => void;
}

export function BestWindowSection({
  data,
  hourly,
  meta,
  duration,
  onDurationChange,
}: BestWindowSectionProps) {
  if (!data) {
    return (
      <EmptyState
        title="No forecast recommendations yet"
        description="Select a location above to identify comparatively cleaner time windows."
      />
    );
  }

  const primary = data.recommendations[0];
  const alternatives = data.recommendations.slice(1);
  const next24 = hourly.slice(0, 24).map((pt) => ({
    ...pt,
    hourLabel: formatShortHour(pt.time),
  }));

  const highlightStartLabel = primary ? formatShortHour(primary.start) : undefined;
  const highlightEndIdx = primary
    ? next24.findIndex((pt) => pt.time >= primary.end)
    : -1;
  const highlightEndLabel =
    highlightEndIdx > 0
      ? next24[highlightEndIdx].hourLabel
      : primary
        ? next24[next24.length - 1]?.hourLabel
        : undefined;

  return (
    <motion.section
      aria-label="Best Time Window recommendation engine"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      style={{ background: 'var(--mint-gradient)' }}
      className="rounded-[22px] border border-[var(--accent-border)] p-5 shadow-[var(--card-shadow)] sm:rounded-[24px] sm:p-8 lg:p-10"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Best Time Window Engine
          </span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Find your cleaner window.
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Explore forecast-based time slots with comparatively lower predicted pollution.
          </p>
        </div>

        <div
          className="grid w-full grid-cols-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-sm sm:inline-flex sm:w-auto sm:self-start"
          role="group"
          aria-label="Select activity duration"
        >
          {([1, 2, 3] as const).map((hrs) => (
            <button
              key={hrs}
              type="button"
              onClick={() => onDurationChange(hrs)}
              className={`min-h-[40px] rounded-[10px] px-3 py-2 text-xs font-semibold transition sm:min-h-0 sm:px-3.5 ${
                duration === hrs
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {hrs} {hrs === 1 ? 'hour' : 'hours'}
            </button>
          ))}
        </div>
      </div>

      {data.recommendations.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Insufficient complete hours"
            description="Not enough consecutive forecast hours were available for this duration."
          />
        </div>
      ) : (
        <div className="mt-8 grid min-w-0 items-stretch gap-8 lg:grid-cols-12">
          {/* Left: Top #1 Highlight + #2/#3 Alternatives */}
          <div className="flex min-w-0 flex-col justify-between space-y-5 lg:col-span-6">
            {primary && (
              <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold uppercase tracking-wider text-[var(--accent)]">
                    Best Available Window · {primary.duration_hours}h
                  </span>
                  <span className="font-medium text-[var(--text-muted)]">
                    {formatDayTag(primary.start)}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <h3 className="tabular-nums text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                    {formatWindowRange(primary.start, primary.end)}
                  </h3>
                  {primary.percent_better_than_avg > 0 && (
                    <span className="rounded-full bg-[var(--low-bg)] px-3 py-1 text-xs font-semibold text-[var(--low-text)]">
                      {primary.percent_better_than_avg}% lower PM2.5
                    </span>
                  )}
                </div>

                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {primary.reason}
                </p>

                <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-[var(--border-subtle)] pt-4 text-xs sm:gap-4 sm:text-sm">
                  <div>
                    <span className="text-[11px] text-[var(--text-muted)] sm:text-xs">Avg PM2.5</span>
                    <p className="tabular-nums mt-0.5 font-bold text-[var(--text-primary)]">
                      {primary.average_pm25.toFixed(1)} µg/m³
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-muted)] sm:text-xs">Avg PM10</span>
                    <p className="tabular-nums mt-0.5 font-bold text-[var(--text-primary)]">
                      {primary.average_pm10 !== null ? `${primary.average_pm10.toFixed(1)} µg/m³` : 'N/A'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-muted)] sm:text-xs">Avg Wind</span>
                    <p className="tabular-nums mt-0.5 inline-flex items-center gap-1 font-bold text-[var(--text-primary)]">
                      <Wind className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                      {formatMetric(primary.wind_speed_avg, 'km/h')}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {alternatives.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2">
                {alternatives.map((rec) => (
                  <div
                    key={`${rec.rank}-${rec.start}`}
                    className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)]"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span className="font-semibold">Alternative #{rec.rank}</span>
                      <span>{formatDayTag(rec.start)}</span>
                    </div>
                    <p className="tabular-nums mt-1.5 text-base font-bold text-[var(--text-primary)]">
                      {formatWindowRange(rec.start, rec.end)}
                    </p>
                    <p className="tabular-nums mt-0.5 text-xs font-semibold text-[var(--accent)]">
                      Avg PM2.5: {rec.average_pm25.toFixed(1)} µg/m³
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Hourly Forecast Visualization Highlighting Recommended Window */}
          <div className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--card-shadow)] sm:p-6 lg:col-span-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Recommended Window in 24h Curve
                </h3>
                <span className="text-[11px] text-[var(--text-muted)] sm:text-xs">
                  Lowest PM2.5 highlighted
                </span>
              </div>
              <div className="mt-4 h-52 w-full sm:h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={next24} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis
                      dataKey="hourLabel"
                      minTickGap={22}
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
                      formatter={(val: number) => [`${val} µg/m³`, 'Predicted PM2.5']}
                    />
                    {highlightStartLabel && highlightEndLabel && (
                      <ReferenceArea
                        x1={highlightStartLabel}
                        x2={highlightEndLabel}
                        fill="#22C55E"
                        fillOpacity={0.22}
                        stroke="#16A34A"
                        strokeDasharray="3 3"
                      />
                    )}
                    <Area
                      type="monotone"
                      dataKey="pm2_5"
                      stroke="#0f766e"
                      strokeWidth={2.5}
                      fill="#A8E6CF"
                      fillOpacity={0.45}
                      connectNulls={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  {meta?.source || 'Open-Meteo Model Forecast'} ·{' '}
                  {meta ? formatTimestampReadable(meta.fetched_at) : 'Live'}
                </span>
                {meta?.stale && (
                  <span className="font-semibold text-[var(--high-text)]">Stale cache fallback</span>
                )}
              </div>
              <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">{data.disclaimer}</p>
            </div>
          </div>
        </div>
      )}
    </motion.section>
  );
}
