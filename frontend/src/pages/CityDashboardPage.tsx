import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAppContext } from '../contexts/AppContext';
import { searchCities } from '../services/apiClient';
import { AQIHero } from '../components/aqi/AQIHero';
import { PollutantGrid } from '../components/aqi/PollutantGrid';
import { WeatherStrip } from '../components/aqi/WeatherStrip';
import { HourlyForecastSection } from '../components/forecast/HourlyForecastSection';
import { LocationHeader } from '../components/layout/LocationHeader';
import { ExploreMapSection } from '../components/maps/ExploreMapSection';
import { BestWindowSection } from '../components/recommendations/BestWindowSection';
import { ErrorBanner, LoadingSkeleton } from '../components/StatusStates';

export function CityDashboardPage() {
  const { cityId } = useParams<{ cityId: string }>();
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
  } = useAppContext();

  const [resolvingCity, setResolvingCity] = useState(false);

  useEffect(() => {
    if (!cityId) return;
    const cleanName = decodeURIComponent(cityId).replace(/-/g, ' ').trim();
    if (!cleanName || selectedLocation.name.toLowerCase() === cleanName.toLowerCase()) return;

    const savedMatch = savedLocations.find(
      (s) => s.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (savedMatch) {
      setSelectedLocation(savedMatch);
      return;
    }

    let active = true;
    setResolvingCity(true);
    searchCities(cleanName, undefined, 'ALL')
      .then((results) => {
        if (active && results[0]) {
          setSelectedLocation(results[0]);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setResolvingCity(false);
      });

    return () => {
      active = false;
    };
  }, [cityId]);

  return (
    <div className="space-y-10">
      <LocationHeader />
      {(loading || resolvingCity) && !airQuality && <LoadingSkeleton />}
      {!loading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {airQuality && (
        <>
          <AQIHero data={airQuality} meta={meta} />
          <WeatherStrip weather={airQuality.weather} />
          <PollutantGrid current={airQuality.current} />
          <BestWindowSection
            data={recommendations}
            hourly={forecast?.hourly ?? []}
            meta={meta}
            duration={duration}
            onDurationChange={setDuration}
          />
          <HourlyForecastSection data={forecast} />
          <ExploreMapSection
            currentLocation={selectedLocation}
            savedLocations={savedLocations}
            cpcbStations={airQuality.cpcb_stations}
            theme={theme}
          />
        </>
      )}
    </div>
  );
}
