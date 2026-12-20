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

  const initialLoading = loading && !airQuality;

  return (
    <div className="space-y-10">
      <LocationHeader />
      {initialLoading && <LoadingSkeleton />}
      {!initialLoading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {!initialLoading && (!error || airQuality) && (
        <>
          <ExploreMapSection
            currentLocation={selectedLocation}
            savedLocations={savedLocations}
            cpcbStations={airQuality?.cpcb_stations ?? []}
            theme={theme}
          />
          <LocationUncertaintyComparison />
          <CityComparisonSection
            currentLocation={selectedLocation}
            theme={theme}
            onSelectLocation={setSelectedLocation}
          />
        </>
      )}
    </div>
  );
}
