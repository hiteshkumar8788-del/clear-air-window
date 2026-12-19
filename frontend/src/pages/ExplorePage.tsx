import { useAppContext } from '../contexts/AppContext';
import { CityComparisonSection } from '../components/analytics/CityComparisonSection';
import { LocationUncertaintyComparison } from '../components/analytics/LocationUncertaintyComparison';
import { LocationHeader } from '../components/layout/LocationHeader';
import { ExploreMapSection } from '../components/maps/ExploreMapSection';
import { ErrorBanner, LoadingSkeleton } from '../components/StatusStates';

export function ExplorePage() {
  const {
    theme,
    selectedLocation,
    setSelectedLocation,
    savedLocations,
    airQuality,
    loading,
    error,
    refresh,
  } = useAppContext();

  return (
    <div className="space-y-10">
      <LocationHeader />
      {loading && <LoadingSkeleton />}
      {!loading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {!loading && !error && (
        <>
          <ExploreMapSection
            currentLocation={selectedLocation}
            savedLocations={savedLocations}
            cpcbStations={airQuality?.cpcb_stations ?? []}
            theme={theme}
            onSelectLocation={setSelectedLocation}
          />
          <CityComparisonSection
            currentLocation={selectedLocation}
            theme={theme}
            onSelectLocation={setSelectedLocation}
          />
          <LocationUncertaintyComparison />
        </>
      )}
    </div>
  );
}
