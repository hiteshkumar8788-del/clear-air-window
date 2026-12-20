import axios, { AxiosError, type Method } from 'axios';
import type {
  AirQualityResponseData,
  AlertCondition,
  AlertEvaluationItem,
  AlertPollutant,
  AlertRule,
  ApiEnvelope,
  ApiMeta,
  AssistantResponse,
  CityComparisonItem,
  ForecastResponseData,
  HealthStatusData,
  HistoricalTrendsData,
  LocationPoint,
  RecommendationsResponseData,
  TwoPinComparisonSnapshot,
  UserPreferences,
} from '../types/api';
import type { IndiaHierarchyResponse } from '../types/hierarchy';
import {
  fallbackAirQuality,
  fallbackAskAssistant,
  fallbackCompareCities,
  fallbackDeleteAlert,
  fallbackEvaluateAlerts,
  fallbackForecast,
  fallbackGetPreferences,
  fallbackHistory,
  fallbackIndiaHierarchy,
  fallbackListAlerts,
  fallbackRecommendations,
  fallbackReverseLookupLocation,
  fallbackSaveAlert,
  fallbackSavePreferences,
  fallbackSearchCities,
} from './staticFallback';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

const http = axios.create({
  baseURL: BASE_URL || undefined,
  timeout: 10000,
  headers: {
    Accept: 'application/json',
  },
});

async function requestApi<T>(
  path: string,
  method: Method = 'GET',
  body?: unknown
): Promise<{ data: T; meta: ApiMeta }> {
  try {
    const response = await http.request<ApiEnvelope<T>>({
      url: path,
      method,
      data: body,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
    });

    const json = response.data;
    if (!json || typeof json !== 'object' || !json.success || !json.data) {
      if (typeof response.data === 'string') {
        throw new Error(`BACKEND_UNAVAILABLE:${response.status}`);
      }
      throw new Error(json?.error?.message || `Request failed with status ${response.status}`);
    }

    return {
      data: json.data,
      meta: json.meta ?? {
        source: 'Open-Meteo',
        data_type: 'model_forecast',
        fetched_at: new Date().toISOString(),
        cache_hit: false,
        stale: false,
      },
    };
  } catch (err) {
    if (err instanceof AxiosError) {
      const status = err.response?.status;
      const errData = err.response?.data as ApiEnvelope<unknown> | string | undefined;
      if (errData && typeof errData === 'object' && errData.error?.message) {
        throw new Error(errData.error.message);
      }
      if (!err.response || status === 404 || typeof errData === 'string') {
        throw new Error(`BACKEND_UNAVAILABLE:${status ?? 'network'}`);
      }
    }
    throw err;
  }
}

function shouldUseStaticFallback(err: unknown): boolean {
  if (BASE_URL) return false;
  return err instanceof Error && err.message.startsWith('BACKEND_UNAVAILABLE');
}

export async function fetchHealthStatus(): Promise<HealthStatusData> {
  try {
    const res = await requestApi<HealthStatusData>('/api/health');
    return res.data;
  } catch {
    return {
      status: 'static-mode',
      cache_mode: 'static-browser',
      aws_integrations: {
        dynamodb_cache: 'static-fallback',
        dynamodb_preferences: 'localStorage-fallback',
        dynamodb_alerts: 'localStorage-fallback',
        sns_alerts: 'aws-sam-ready',
        bedrock_assistant: 'browser-fallback',
        cloudwatch_metrics: 'aws-sam-ready',
        eventbridge_schedule: 'defined-in-sam',
      },
      timestamp: new Date().toISOString(),
    };
  }
}

export async function fetchAirQuality(lat: number, lon: number, name: string, includeStations = false) {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), name, city: name });
  if (includeStations) params.set('includeStations', 'true');
  try {
    return await requestApi<AirQualityResponseData>(`/api/air-quality?${params.toString()}`);
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackAirQuality(lat, lon, name);
    throw err;
  }
}

export async function fetchForecast(lat: number, lon: number, name: string, hours = 24) {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), name, hours: String(hours) });
  try {
    return await requestApi<ForecastResponseData>(`/api/forecast?${params.toString()}`);
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackForecast(lat, lon, name, hours);
    throw err;
  }
}

export async function fetchHistory(lat: number, lon: number, name: string, days = 7) {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), name, days: String(days) });
  try {
    return await requestApi<HistoricalTrendsData>(`/api/history?${params.toString()}`);
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackHistory(lat, lon, name, days);
    throw err;
  }
}

export async function fetchRecommendations(lat: number, lon: number, name: string, duration: 1 | 2 | 3) {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon), name, duration: String(duration) });
  try {
    return await requestApi<RecommendationsResponseData>(`/api/recommendations?${params.toString()}`);
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackRecommendations(lat, lon, name, duration);
    throw err;
  }
}

export async function searchCities(query: string, stateName?: string, countryCode = 'ALL'): Promise<LocationPoint[]> {
  const params = new URLSearchParams({ q: query, country: countryCode });
  if (stateName) params.set('state', stateName);
  try {
    const res = await requestApi<{ results: LocationPoint[] }>(`/api/locations/search?${params.toString()}`);
    return res.data.results;
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackSearchCities(query);
    throw err;
  }
}

export async function fetchIndiaHierarchy(): Promise<IndiaHierarchyResponse> {
  try {
    const res = await requestApi<IndiaHierarchyResponse>('/api/locations/search?mode=hierarchy');
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackIndiaHierarchy();
    throw err;
  }
}

export async function reverseLookupLocation(lat: number, lon: number): Promise<LocationPoint> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lon) });
  try {
    const res = await requestApi<{ results: LocationPoint[] }>(`/api/locations/search?${params.toString()}`);
    const first = res.data.results[0];
    if (first && !/^Location\s*\(/i.test(first.name)) {
      return first;
    }
  } catch {
    // Fall through to browser + nearest-location lookup below
  }
  return fallbackReverseLookupLocation(lat, lon);
}

export async function fetchCityComparisons(locations?: LocationPoint[]) {
  const params = new URLSearchParams();
  if (locations && locations.length > 0) {
    params.set(
      'locations',
      locations.map((loc) => `${loc.name}|${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}`).join(';')
    );
  }
  const qs = params.toString();
  try {
    return await requestApi<{ comparisons: CityComparisonItem[] }>(`/api/locations/compare${qs ? `?${qs}` : ''}`);
  } catch (err) {
    if (shouldUseStaticFallback(err)) return fallbackCompareCities(locations);
    throw err;
  }
}

export async function fetchPreferences(userId = 'default-user'): Promise<{ preferences: UserPreferences; storage_mode: string }> {
  try {
    const res = await requestApi<{ preferences: UserPreferences; storage_mode: string }>(
      `/api/preferences?user_id=${encodeURIComponent(userId)}`
    );
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      return { preferences: fallbackGetPreferences(userId), storage_mode: 'localStorage' };
    }
    throw err;
  }
}

export async function savePreferences(
  payload: Partial<UserPreferences> & { user_id?: string }
): Promise<{ preferences: UserPreferences; storage_mode: string }> {
  const userId = payload.user_id || 'default-user';
  try {
    const res = await requestApi<{ preferences: UserPreferences; storage_mode: string }>(
      '/api/preferences',
      'POST',
      { ...payload, user_id: userId }
    );
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      return { preferences: fallbackSavePreferences({ ...payload, user_id: userId }), storage_mode: 'localStorage' };
    }
    throw err;
  }
}

export async function fetchAlerts(userId: string): Promise<{
  alerts: AlertRule[];
  storage_mode: string;
  sns_configured: boolean;
  email_configured?: boolean;
  sms_configured?: boolean;
}> {
  try {
    const res = await requestApi<{
      alerts: AlertRule[];
      storage_mode: string;
      sns_configured: boolean;
      email_configured?: boolean;
      sms_configured?: boolean;
    }>(
      `/api/alerts?user_id=${encodeURIComponent(userId)}`
    );
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      return {
        alerts: fallbackListAlerts(userId),
        storage_mode: 'localStorage',
        sns_configured: false,
        email_configured: false,
        sms_configured: false,
      };
    }
    throw err;
  }
}

export async function createAlertRule(payload: {
  user_id: string;
  location_name: string;
  lat: number;
  lon: number;
  pollutant: AlertPollutant;
  condition?: AlertCondition;
  activity_name?: string;
  time_window_start?: string;
  time_window_end?: string;
  threshold: number;
  notification_destination: string;
  mobile_destination?: string;
}): Promise<{
  alert: AlertRule;
  sns_mode: string;
  initial_evaluation: AlertEvaluationItem | null;
  storage_mode: string;
  email_configured?: boolean;
  sms_configured?: boolean;
}> {
  const userId = payload.user_id;
  try {
    const res = await requestApi<{
      alert: AlertRule;
      sns_mode: string;
      initial_evaluation: AlertEvaluationItem | null;
      storage_mode: string;
      email_configured?: boolean;
      sms_configured?: boolean;
    }>('/api/alerts', 'POST', { ...payload, user_id: userId });
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      const alert = fallbackSaveAlert({ ...payload, user_id: userId });
      const evals = await fallbackEvaluateAlerts(userId);
      return {
        alert,
        sns_mode: 'local',
        initial_evaluation: evals.find((e) => e.alert_id === alert.alert_id) ?? null,
        storage_mode: 'localStorage',
        email_configured: false,
        sms_configured: false,
      };
    }
    throw err;
  }
}

export async function evaluateUserAlerts(userId: string): Promise<{
  evaluated_count: number;
  triggered_count: number;
  evaluations: AlertEvaluationItem[];
  sns_configured: boolean;
  email_configured?: boolean;
  sms_configured?: boolean;
}> {
  try {
    const res = await requestApi<{
      evaluated_count: number;
      triggered_count: number;
      evaluations: AlertEvaluationItem[];
      sns_configured: boolean;
      email_configured?: boolean;
      sms_configured?: boolean;
    }>(`/api/alerts/evaluate?user_id=${encodeURIComponent(userId)}`, 'POST');
    return res.data;
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      const evaluations = await fallbackEvaluateAlerts(userId);
      return {
        evaluated_count: evaluations.length,
        triggered_count: evaluations.filter((e) => e.triggered).length,
        evaluations,
        sns_configured: false,
        email_configured: false,
        sms_configured: false,
      };
    }
    throw err;
  }
}

export async function deleteAlertRule(alertId: string, userId: string): Promise<void> {
  try {
    await requestApi<{ deleted: boolean }>(
      `/api/alerts?user_id=${encodeURIComponent(userId)}&alert_id=${encodeURIComponent(alertId)}`,
      'DELETE'
    );
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      fallbackDeleteAlert(alertId, userId);
      return;
    }
    throw err;
  }
}

export async function askAssistant(payload: {
  question: string;
  lat: number;
  lon: number;
  name: string;
  duration: 1 | 2 | 3;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  language?: 'auto' | 'en' | 'hi';
  user_name?: string;
  comparison_context?: TwoPinComparisonSnapshot;
}): Promise<{ data: AssistantResponse; meta: ApiMeta }> {
  const cleanComparison = payload.comparison_context
    ? {
        pinA: payload.comparison_context.pinA,
        pinB: payload.comparison_context.pinB,
        timeMode: payload.comparison_context.timeMode,
        windowLabel: payload.comparison_context.windowLabel,
        winnerId: payload.comparison_context.winnerId,
        verdictHeadline: payload.comparison_context.verdictHeadline,
      }
    : undefined;

  const wirePayload = { ...payload, comparison_context: cleanComparison };

  try {
    return await requestApi<AssistantResponse>('/api/assistant', 'POST', wirePayload);
  } catch (err) {
    if (shouldUseStaticFallback(err)) {
      return fallbackAskAssistant(
        payload.question,
        payload.lat,
        payload.lon,
        payload.name,
        payload.duration,
        payload.language,
        payload.user_name,
        payload.history,
        cleanComparison
      );
    }
    throw err;
  }
}
