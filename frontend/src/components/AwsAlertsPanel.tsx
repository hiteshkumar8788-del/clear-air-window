import { useEffect, useId, useState } from 'react';
import { BellPlus, Play, Trash2 } from 'lucide-react';
import { useAppContext } from '../contexts/AppContext';
import {
  createAlertRule,
  deleteAlertRule,
  evaluateUserAlerts,
  fetchAlerts,
} from '../services/apiClient';
import type {
  AlertEvaluationItem,
  AlertRule,
  LocationPoint,
} from '../types/api';

interface AwsAlertsPanelProps {
  location: LocationPoint;
  defaultThreshold?: number;
}

function formatClock12Short(hhmm: string): string {
  const [hStr, mStr = '00'] = hhmm.split(':');
  const h = Number(hStr);
  if (!Number.isFinite(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function AwsAlertsPanel({ location, defaultThreshold = 150 }: AwsAlertsPanelProps) {
  const { accountUserId, setAlertEvaluations } = useAppContext();
  const activeUserId = accountUserId ?? 'guest-user';

  const activityId = useId();
  const thresholdId = useId();
  const startTimeId = useId();
  const endTimeId = useId();
  const suggestionsId = useId();

  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [activityName, setActivityName] = useState('Morning Walk');
  const [threshold, setThreshold] = useState<number>(defaultThreshold);
  const [timeStart, setTimeStart] = useState('06:00');
  const [timeEnd, setTimeEnd] = useState('09:00');
  const [saving, setSaving] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [evaluations, setEvaluations] = useState<AlertEvaluationItem[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setThreshold(defaultThreshold);
  }, [defaultThreshold]);

  useEffect(() => {
    setStatusMessage(null);
    let active = true;
    void fetchAlerts(activeUserId)
      .then((res) => {
        if (active) setAlerts(res.alerts);
      })
      .catch(() => {
        if (active) setAlerts([]);
      });

    return () => {
      active = false;
    };
  }, [activeUserId]);

  async function handleCreateAlert(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMessage(null);
    try {
      const hasTimeWindow = Boolean(timeStart.trim() && timeEnd.trim());
      const res = await createAlertRule({
        user_id: activeUserId,
        location_name: location.name,
        lat: location.lat,
        lon: location.lon,
        pollutant: 'us_aqi',
        condition: 'below',
        activity_name: activityName.trim() || 'Outdoor Activity',
        time_window_start: hasTimeWindow ? timeStart : undefined,
        time_window_end: hasTimeWindow ? timeEnd : undefined,
        threshold,
        notification_destination: 'in-app',
      });
      setAlerts((prev) => [res.alert, ...prev]);

      if (res.initial_evaluation) {
        const nextEvals = [
          res.initial_evaluation,
          ...evaluations.filter((ev) => ev.alert_id !== res.initial_evaluation?.alert_id),
        ];
        setEvaluations(nextEvals);
        setAlertEvaluations(nextEvals);
        setStatusMessage(
          res.initial_evaluation.triggered ? res.initial_evaluation.message : 'Alert added.'
        );
      } else {
        setStatusMessage('Alert added.');
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not save alert.');
    } finally {
      setSaving(false);
    }
  }

  async function handleEvaluateAll() {
    setEvaluating(true);
    setStatusMessage(null);
    try {
      const res = await evaluateUserAlerts(activeUserId);
      setEvaluations(res.evaluations);
      setAlertEvaluations(res.evaluations);
      const count = res.evaluations.filter((ev) => ev.triggered).length;
      setStatusMessage(
        count > 0 ? `${count} alert(s) matched right now.` : 'Checked — waiting for your target AQI.'
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setEvaluating(false);
    }
  }

  async function handleDelete(alertId: string) {
    await deleteAlertRule(alertId, activeUserId);
    setAlerts((prev) => prev.filter((a) => a.alert_id !== alertId));
    const nextEvals = evaluations.filter((e) => e.alert_id !== alertId);
    setEvaluations(nextEvals);
    setAlertEvaluations(nextEvals);
  }

  return (
    <section
      aria-label="Activity alerts"
      className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-[var(--text-primary)]">
          Activity Alert · {location.name}
        </h3>

        <button
          type="button"
          onClick={handleEvaluateAll}
          disabled={evaluating || alerts.length === 0}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)] disabled:opacity-50 sm:min-h-[32px]"
        >
          <Play className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          {evaluating ? 'Checking...' : 'Check Now'}
        </button>
      </div>

      <form onSubmit={handleCreateAlert} className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-12 sm:items-end">
        <div className="col-span-2 sm:col-span-3">
          <label
            htmlFor={activityId}
            className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
          >
            Activity
          </label>
          <input
            id={activityId}
            list={suggestionsId}
            type="text"
            value={activityName}
            onChange={(e) => setActivityName(e.target.value)}
            placeholder="Morning Walk"
            className="h-11 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] px-3 text-base text-[var(--text-primary)] sm:h-9 sm:px-2.5 sm:text-xs"
          />
          <datalist id={suggestionsId}>
            <option value="Morning Walk" />
            <option value="Jogging" />
            <option value="Cycling" />
            <option value="Kids Play" />
            <option value="Evening Party" />
          </datalist>
        </div>

        <div className="sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
            When US AQI
          </span>
          <div
            aria-label="Condition fixed to is below"
            className="flex h-11 w-full items-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 text-base font-medium text-[var(--text-primary)] sm:h-9 sm:px-2.5 sm:text-xs"
          >
            Is below
          </div>
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor={thresholdId}
            className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
          >
            Target AQI
          </label>
          <input
            id={thresholdId}
            type="number"
            inputMode="numeric"
            min={5}
            max={500}
            required
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="tabular-nums h-11 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] px-3 text-base text-[var(--text-primary)] sm:h-9 sm:px-2.5 sm:text-xs"
          />
        </div>

        <div className="col-span-2 grid grid-cols-2 gap-2 sm:col-span-3">
          <div>
            <label
              htmlFor={startTimeId}
              className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
            >
              From
            </label>
            <input
              id={startTimeId}
              type="time"
              value={timeStart}
              onChange={(e) => setTimeStart(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] px-2 text-base text-[var(--text-primary)] sm:h-9 sm:text-xs"
            />
          </div>
          <div>
            <label
              htmlFor={endTimeId}
              className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
            >
              To
            </label>
            <input
              id={endTimeId}
              type="time"
              value={timeEnd}
              onChange={(e) => setTimeEnd(e.target.value)}
              className="h-11 w-full rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-surface-alt)] px-2 text-base text-[var(--text-primary)] sm:h-9 sm:text-xs"
            />
          </div>
        </div>

        <div className="col-span-2 sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50 sm:h-9"
          >
            <BellPlus className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? 'Saving...' : 'Set Alert'}
          </button>
        </div>
      </form>

      {statusMessage && (
        <p aria-live="polite" className="mt-3 text-xs font-medium text-[var(--accent)]">
          {statusMessage}
        </p>
      )}

      {alerts.length > 0 && (
        <ul className="mt-4 divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)]">
          {alerts.map((rule) => {
            const evalItem = evaluations.find((ev) => ev.alert_id === rule.alert_id);
            const op = (rule.condition ?? 'above') === 'below' ? '<' : '>';
            const slotStr =
              rule.time_window_start && rule.time_window_end
                ? ` · ${formatClock12Short(rule.time_window_start)} – ${formatClock12Short(rule.time_window_end)}`
                : '';
            return (
              <li
                key={rule.alert_id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {rule.activity_name || 'Activity'} ({rule.location_name})
                  </span>{' '}
                  <span className="text-[var(--text-secondary)]">
                    · US AQI {op} {rule.threshold}
                    {slotStr}
                  </span>
                  {evalItem && (
                    <span
                      className={`ml-2 font-semibold ${
                        evalItem.triggered ? 'text-[var(--low-text)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      [{evalItem.triggered ? 'Ready' : 'Waiting'}:{' '}
                      {evalItem.current_value !== null ? Math.round(evalItem.current_value) : 'N/A'}]
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(rule.alert_id)}
                  aria-label={`Delete alert for ${rule.activity_name || rule.location_name}`}
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--high-text)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
