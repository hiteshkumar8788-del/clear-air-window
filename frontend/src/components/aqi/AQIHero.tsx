import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Clock, MessageCircle } from 'lucide-react';
import { useAppContext } from '../../contexts/AppContext';
import type { AirQualityResponseData, ApiMeta } from '../../types/api';
import { getAqiGaugeColor } from '../../utils/aqiLabels';
import { formatTimestampReadable } from '../../utils/formatters';
import { AqiCharacter } from './AqiCharacter';
import { AQIGauge } from './AQIGauge';

interface AQIHeroProps {
  data: AirQualityResponseData;
  meta: ApiMeta | null;
}

export function AQIHero({ data, meta }: AQIHeroProps) {
  const { theme } = useAppContext();
  const { current, location } = data;
  const indicatorColor = getAqiGaugeColor(current.us_aqi_category.level);

  return (
    <motion.section
      aria-label="Current air quality summary"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      style={{ background: 'var(--hero-gradient)' }}
      className="relative overflow-hidden rounded-[22px] p-5 text-white shadow-sm sm:rounded-[24px] sm:p-8 lg:p-10"
    >
      {theme === 'festive' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="festive-bokeh-orb absolute -left-8 -top-8 h-40 w-40 rounded-full bg-[#ffffff]/15 blur-2xl"
            style={{ animationDuration: '4s' }}
          />
          <div
            className="festive-bokeh-orb absolute right-10 -top-8 h-44 w-44 rounded-full bg-[#22c55e]/25 blur-2xl"
            style={{ animationDuration: '4.8s', animationDelay: '0.6s' }}
          />
          <div
            className="festive-bokeh-orb absolute -bottom-8 left-1/3 h-36 w-36 rounded-full bg-[#ef4444]/25 blur-2xl"
            style={{ animationDuration: '4.4s', animationDelay: '1.1s' }}
          />
        </div>
      )}
      <div className="relative grid min-w-0 items-center gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="min-w-0 space-y-3.5 lg:col-span-6 lg:space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-widest text-[#A8E6CF]">
              Current Air Quality
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
              US AQI · Open-Meteo Model
            </span>
          </div>

          <div className="flex flex-wrap items-baseline gap-3 sm:gap-4">
            <span className="tabular-nums text-5xl font-bold tracking-tight sm:text-7xl lg:text-[80px] lg:leading-none">
              {current.us_aqi !== null ? Math.round(current.us_aqi) : 'N/A'}
            </span>
            <span
              className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold text-white sm:px-3.5 sm:text-sm"
              style={{ backgroundColor: indicatorColor }}
            >
              {current.us_aqi_category.label}
            </span>
          </div>

          <p className="max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
            {current.us_aqi_category.guidance}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-[#A8E6CF]" aria-hidden="true" />
              Reading: {formatTimestampReadable(current.measured_at)}
            </span>
            <span className="hidden sm:inline">·</span>
            <span>
              {location.name} ({meta?.stale ? 'Cached fallback' : meta?.cache_hit ? 'Cached' : 'Live fetch'})
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5 pt-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
            <Link
              to="/best-time"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#A8E6CF] px-4 py-2.5 text-xs font-semibold text-[#101D2B] transition hover:bg-[#95dec3] sm:w-auto"
            >
              Find Cleaner Window
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to="/assistant"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/15 sm:w-auto"
            >
              <MessageCircle className="h-3.5 w-3.5 text-[#A8E6CF]" aria-hidden="true" />
              Ask Voice &amp; Text AI
            </Link>
          </div>
        </div>

        <div className="flex min-w-0 flex-row flex-wrap items-center justify-around gap-3 pt-1 sm:justify-center sm:gap-6 lg:col-span-6 lg:justify-end">
          <AqiCharacter
            level={current.us_aqi_category.level}
            aqi={current.us_aqi}
            theme={theme}
          />
          <AQIGauge aqi={current.us_aqi} category={current.us_aqi_category} />
        </div>
      </div>
    </motion.section>
  );
}
