import { useAppContext } from '../contexts/AppContext';
import { ActivityAlertBanner } from '../components/alerts/ActivityAlertBanner';
import { AQIHero } from '../components/aqi/AQIHero';
import { PollutantGrid } from '../components/aqi/PollutantGrid';
import { WeatherStrip } from '../components/aqi/WeatherStrip';
import { CityComparisonSection } from '../components/analytics/CityComparisonSection';
import { LocationUncertaintyComparison } from '../components/analytics/LocationUncertaintyComparison';
import { HistoricalTrendsSection } from '../components/analytics/HistoricalTrendsSection';
import { HourlyForecastSection } from '../components/forecast/HourlyForecastSection';
import { LocationHeader } from '../components/layout/LocationHeader';
import { ExploreMapSection } from '../components/maps/ExploreMapSection';
import { BestWindowSection } from '../components/recommendations/BestWindowSection';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/StatusStates';

export function OverviewPage() {
  const {
    theme,
    selectedLocation,
    setSelectedLocation,
    duration,
    setDuration,
    savedLocations,
    airQuality,
    forecast,
    recommendations,
    meta,
    loading,
    error,
    refresh,
    visibleAlertEvaluations,
    dismissAlertEvaluation,
  } = useAppContext();

  return (
    <div className="space-y-8 sm:space-y-12">
      <LocationHeader />

      <ActivityAlertBanner
        evaluations={visibleAlertEvaluations}
        onDismiss={dismissAlertEvaluation}
      />

      {loading && !airQuality && <LoadingSkeleton />}

      {!loading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}

      {!loading && !error && !airQuality && (
        <EmptyState
          title="Air-quality information is unavailable"
          description="Air-quality information is currently unavailable for this location."
        />
      )}

      {airQuality && (
        <>
          <AQIHero data={airQuality} meta={meta} />

          <WeatherStrip weather={airQuality.weather} />

          <PollutantGrid current={airQuality.current} />

          <div id="home-section-best-time">
            <BestWindowSection
              data={recommendations}
              hourly={forecast?.hourly ?? []}
              meta={meta}
              duration={duration}
              onDurationChange={setDuration}
            />
          </div>

          <div id="home-section-forecast" className="space-y-8 sm:space-y-12">
            <HourlyForecastSection data={forecast} />

            <HistoricalTrendsSection location={selectedLocation} />
          </div>

          <div id="home-section-map" className="space-y-8 sm:space-y-12">
            <ExploreMapSection
              currentLocation={selectedLocation}
              savedLocations={savedLocations}
              cpcbStations={airQuality.cpcb_stations}
              theme={theme}
            />

            <LocationUncertaintyComparison />

            <CityComparisonSection
              currentLocation={selectedLocation}
              theme={theme}
              onSelectLocation={setSelectedLocation}
            />
          </div>
        </>
      )}
    </div>
  );
}
