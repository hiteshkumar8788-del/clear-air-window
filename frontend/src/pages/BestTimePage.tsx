import { useAppContext } from '../contexts/AppContext';
import { ActivityAlertBanner } from '../components/alerts/ActivityAlertBanner';
import { LocationHeader } from '../components/layout/LocationHeader';
import { BestWindowSection } from '../components/recommendations/BestWindowSection';
import { ErrorBanner, LoadingSkeleton } from '../components/StatusStates';

export function BestTimePage() {
  const {
    recommendations,
    forecast,
    meta,
    duration,
    setDuration,
    loading,
    error,
    refresh,
    visibleAlertEvaluations,
    dismissAlertEvaluation,
  } = useAppContext();

  return (
    <div className="space-y-8">
      <LocationHeader />
      <ActivityAlertBanner
        evaluations={visibleAlertEvaluations}
        onDismiss={dismissAlertEvaluation}
      />
      {loading && !recommendations && <LoadingSkeleton />}
      {!loading && error && <ErrorBanner message={error} onRetry={() => void refresh()} />}
      {(recommendations || (!loading && !error)) && (
        <BestWindowSection
          data={recommendations}
          hourly={forecast?.hourly ?? []}
          meta={meta}
          duration={duration}
          onDurationChange={setDuration}
        />
      )}
    </div>
  );
}
