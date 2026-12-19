import { useId, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { useAppContext } from '../../contexts/AppContext';
import {
  AQI_SCALE_METRICS,
  AQI_SCALE_TIERS,
  resolveTierIndexForValue,
  type ScaleMetricId,
} from '../../data/aqiScaleData';

export function Footer() {
  const { airQuality, selectedLocation } = useAppContext();
  const [selectedMetricId, setSelectedMetricId] = useState<ScaleMetricId>('aqi');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();
  const prefersReducedMotion = useReducedMotion();

  const activeMetric =
    AQI_SCALE_METRICS.find((item) => item.id === selectedMetricId) ?? AQI_SCALE_METRICS[0];
  const currentValue = activeMetric.extractCurrent(airQuality?.current);
  const currentTierIndex =
    selectedMetricId === 'aqi' && airQuality?.current?.us_aqi_category
      ? AQI_SCALE_TIERS.findIndex((tier) => tier.level === airQuality.current.us_aqi_category.level)
      : resolveTierIndexForValue(activeMetric, currentValue);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % AQI_SCALE_METRICS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + AQI_SCALE_METRICS.length) % AQI_SCALE_METRICS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = AQI_SCALE_METRICS.length - 1;
    }

    if (nextIndex === null) return;
    event.preventDefault();
    const targetMetric = AQI_SCALE_METRICS[nextIndex];
    setSelectedMetricId(targetMetric.id);
    const targetButton = tabRefs.current[nextIndex];
    targetButton?.focus();
    targetButton?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <footer
      style={{ background: 'var(--footer-bg)' }}
      className="mt-16 text-[var(--footer-text)]"
      aria-label="Air Quality Scale and Health Guide"
    >
      <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6 lg:px-8">
        {/* Heading + Accessible Single-Row Pollutant Tabs */}
        <div className="flex min-w-0 flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                AQI Scale &amp; Health Guide
              </h2>
              {currentValue !== null && selectedLocation?.name && (
                <span className="tabular-nums inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#A8E6CF] ring-1 ring-white/15">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        currentTierIndex !== null && currentTierIndex >= 0
                          ? AQI_SCALE_TIERS[currentTierIndex].color
                          : '#A8E6CF',
                    }}
                    aria-hidden="true"
                  />
                  {selectedLocation.name}: {activeMetric.formatValue(currentValue)}{' '}
                  {activeMetric.unit === 'Index' ? activeMetric.shortLabel : activeMetric.unit}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 sm:text-sm">{activeMetric.standardNote}</p>
          </div>

          <div
            role="tablist"
            aria-label="Select pollutant or index scale"
            className="no-scrollbar flex w-full max-w-full min-w-0 snap-x snap-proximity items-center gap-1.5 overflow-x-auto rounded-2xl bg-black/25 p-1.5 ring-1 ring-white/10 lg:w-auto"
          >
            {AQI_SCALE_METRICS.map((metric, idx) => {
              const isSelected = metric.id === activeMetric.id;
              return (
                <button
                  key={metric.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${baseId}-tab-${metric.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => {
                    setSelectedMetricId(metric.id);
                    tabRefs.current[idx]?.scrollIntoView({
                      block: 'nearest',
                      inline: 'nearest',
                    });
                  }}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`relative min-h-[40px] flex-none snap-start whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    isSelected
                      ? 'bg-white/15 text-white after:absolute after:inset-x-3 after:bottom-0 after:border-b-[3px] after:border-[#A8E6CF]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {metric.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Continuous 6-Segment Color Spectrum Bar */}
        <div className="mt-6 space-y-2" aria-hidden="true">
          <div className="grid grid-cols-6 gap-1.5">
            {AQI_SCALE_TIERS.map((tier, idx) => {
              const isCurrentSegment = currentTierIndex === idx;
              return (
                <div key={tier.level} className="space-y-1.5">
                  <div
                    className={`h-2.5 w-full rounded-full transition-all ${
                      isCurrentSegment
                        ? 'ring-2 ring-white shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                        : 'opacity-85'
                    }`}
                    style={{ backgroundColor: tier.color }}
                  />
                  <div className="hidden flex-col gap-0.5 text-[11px] sm:flex">
                    <span className="truncate font-medium text-white/95">{tier.name}</span>
                    <span className="tabular-nums truncate text-[10px] text-slate-200/80">
                      {activeMetric.ranges[idx]}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3x2 Responsive Cartoon Tier Showcase Grid */}
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${activeMetric.id}`}
          className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {AQI_SCALE_TIERS.map((tier, idx) => {
            const rangeText = activeMetric.ranges[idx];
            const isCurrentTier = currentTierIndex === idx;

            return (
              <motion.article
                key={`${activeMetric.id}-${tier.level}`}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.2, delay: idx * 0.03 }}
                className={`group relative flex items-center gap-3.5 overflow-hidden rounded-2xl p-3.5 backdrop-blur-sm transition-colors sm:gap-4 sm:p-4 ${
                  isCurrentTier
                    ? 'bg-white/[0.13] ring-2 ring-white'
                    : 'bg-white/[0.07] ring-1 ring-white/10 hover:bg-white/[0.10]'
                }`}
              >
                {/* Semantic left color bar */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-3 left-0 w-1 rounded-r-full"
                  style={{ backgroundColor: tier.color }}
                />

                {/* Cute 3D Cartoon Character Portrait */}
                <img
                  src={tier.image}
                  alt={`Cartoon expression for ${tier.name} air quality (${rangeText} ${activeMetric.unit})`}
                  className="aspect-square h-[72px] w-[72px] shrink-0 rounded-2xl border-2 object-cover object-top shadow-lg transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none sm:h-24 sm:w-24"
                  style={{ borderColor: tier.color }}
                />

                {/* Category Metadata, Range & Health Guidance */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: tier.color }}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-bold text-white sm:text-base">{tier.name}</h3>
                      {tier.subtitle && (
                        <span className="text-[11px] font-medium text-slate-300">
                          · {tier.subtitle}
                        </span>
                      )}
                    </div>

                    {isCurrentTier && (
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#101D2B]">
                        Current
                      </span>
                    )}
                  </div>

                  <p className="tabular-nums text-xs font-semibold text-[#A8E6CF]">
                    {rangeText}{' '}
                    <span className="font-normal text-slate-300">
                      {activeMetric.unit === 'Index' ? 'US AQI' : activeMetric.unit}
                    </span>
                  </p>

                  <p className="text-xs leading-relaxed text-slate-200">{tier.healthImpact}</p>

                  <p className="inline-flex items-start gap-1.5 pt-0.5 text-[11px] font-medium text-slate-300">
                    <ShieldCheck
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: tier.color }}
                      aria-hidden="true"
                    />
                    <span>{tier.outdoorTip}</span>
                  </p>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </footer>
  );
}
