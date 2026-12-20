import { useAppContext } from '../contexts/AppContext';
import { HistoricalTrendsSection } from '../components/analytics/HistoricalTrendsSection';
import { WeatherStrip } from '../components/aqi/WeatherStrip';
import { HourlyForecastSection } from '../components/forecast/HourlyForecastSection';
import { LocationHeader } from '../components/layout/LocationHeader';
import { ErrorBanner, LoadingSkeleton } from '../components/StatusStates';

export function ForecastPage() {
  const { selectedLocation, airQuality, forecast, loading, error, refresh } = useAppContext();

  return (
    <div className="space-y-8">
      <LocationHeader />
      {loading && !forecast && <LoadingSkeleton />}
      {!loading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {(forecast || (!loading && !error)) && (
        <>
          {airQuality && <WeatherStrip weather={airQuality.weather} />}
          <HourlyForecastSection data={forecast} defaultExpandedHourly />
          <HistoricalTrendsSection location={selectedLocation} />
        </>
      )}
    </div>
  );
}
