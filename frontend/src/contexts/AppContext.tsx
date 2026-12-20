import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { useAirQualityData } from '../hooks/useAirQualityData';
import { useSavedLocations } from '../hooks/useSavedLocations';
import {
  evaluateUserAlerts,
  fetchPreferences,
  savePreferences,
} from '../services/apiClient';
import type {
  AirQualityResponseData,
  AlertEvaluationItem,
  ApiMeta,
  ForecastResponseData,
  LocationPoint,
  RecommendationsResponseData,
  SavedLocation,
  TwoPinComparisonSnapshot,
  UserProfile,
} from '../types/api';
import { deriveAccountUserId } from '../utils/accountId';
import { findNearestFallbackLocation } from '../services/staticFallback';
import type { AppTheme } from '../utils/aqiLabels';

const PROFILE_STORAGE_KEY = 'clear_air_window_profile_v1';

export const DEFAULT_LOCATION: LocationPoint = {
  name: 'Kolkata',
  admin1: 'West Bengal',
  country: 'India',
  lat: 22.5726,
  lon: 88.3639,
};

export interface AssistantChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  language?: 'en' | 'hi';
  viaVoice?: boolean;
  resolvedLocation?: LocationPoint;
}

function buildWelcomeAssistantMessage(locName: string, firstName?: string): AssistantChatMessage {
  const greetingName = firstName ? ` ${firstName}` : '';
  return {
    id: `welcome-${locName}`,
    role: 'assistant',
    language: 'en',
    text: `Hi${greetingName}! 🌸 I'm your gentle Clear Air companion for ${locName} 🌿. Ask me in English or हिंदी about kids' playtime 🧸, elderly walks 👵🏽, parties 🎉, or comparing two locations 📍!`,
  };
}

interface AppContextValue {
  theme: AppTheme;
  setTheme: (t: AppTheme) => void;
  selectedLocation: LocationPoint;
  setSelectedLocation: (loc: LocationPoint) => void;
  duration: 1 | 2 | 3;
  setDuration: (d: 1 | 2 | 3) => void;
  savedLocations: SavedLocation[];
  saveLocation: (loc: LocationPoint, tag?: SavedLocation['tag']) => void;
  removeLocation: (id: string) => void;
  userProfile: UserProfile | null;
  accountUserId: string | null;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  saveUserProfile: (profile: UserProfile) => Promise<void>;
  signOutProfile: () => Promise<void>;
  alertEvaluations: AlertEvaluationItem[];
  visibleAlertEvaluations: AlertEvaluationItem[];
  setAlertEvaluations: (items: AlertEvaluationItem[]) => void;
  dismissAlertEvaluation: (alertId: string) => void;
  refreshAlerts: () => Promise<AlertEvaluationItem[]>;
  airQuality: AirQualityResponseData | null;
  forecast: ForecastResponseData | null;
  recommendations: RecommendationsResponseData | null;
  meta: ApiMeta | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  twoPinComparison: TwoPinComparisonSnapshot | null;
  setTwoPinComparison: (snapshot: TwoPinComparisonSnapshot | null) => void;
  assistantMessages: AssistantChatMessage[];
  setAssistantMessages: Dispatch<SetStateAction<AssistantChatMessage[]>>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<AppTheme>(() => {
    try {
      const saved = localStorage.getItem('clear_air_window_theme');
      if (saved === 'light' || saved === 'dark' || saved === 'festive') {
        return saved;
      }
      if (saved === 'winter' || saved === 'christmas') {
        return 'festive';
      }
      return 'light';
    } catch {
      return 'light';
    }
  });

  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as UserProfile) : null;
    } catch {
      return null;
    }
  });

  const accountUserId = useMemo(() => deriveAccountUserId(userProfile), [userProfile]);

  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [alertEvaluations, setAlertEvaluations] = useState<AlertEvaluationItem[]>([]);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [twoPinComparison, setTwoPinComparison] = useState<TwoPinComparisonSnapshot | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const scheme = theme === 'dark' ? 'dark' : 'light';
    const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.setAttribute('content', scheme);
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute(
        'content',
        theme === 'dark' ? '#101D2B' : theme === 'festive' ? '#881313' : '#DCE6E3'
      );
    }
    try {
      localStorage.setItem('clear_air_window_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    function handleStorageSync(e: StorageEvent) {
      if (e.key !== 'clear_air_window_theme') return;
      const val = e.newValue;
      if (val === 'light' || val === 'dark' || val === 'festive') {
        setTheme(val);
      }
    }
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

function normalizeLocName(loc: LocationPoint): LocationPoint {
  if (/^Location\s*\(/i.test(loc.name)) {
    const nearest = findNearestFallbackLocation(loc.lat, loc.lon, 250);
    if (nearest) {
      return {
        ...loc,
        name: nearest.name,
        admin1: nearest.admin1,
        country: nearest.country,
        timezone: nearest.timezone ?? loc.timezone,
      };
    }
  }
  const cap = (s: string) =>
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .split(/\s+/)
      .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(' ');
  return {
    ...loc,
    name: cap(loc.name),
    admin1: loc.admin1 ? cap(loc.admin1) : loc.admin1,
  };
}

  const { savedLocations, saveLocation, removeLocation } = useSavedLocations();
  const [selectedLocation, setSelectedLocationState] = useState<LocationPoint>(
    normalizeLocName(savedLocations[0] ?? DEFAULT_LOCATION)
  );
  const setSelectedLocation = useCallback((loc: LocationPoint) => {
    setSelectedLocationState(normalizeLocName(loc));
  }, []);
  const [duration, setDuration] = useState<1 | 2 | 3>(2);

  const [assistantMessages, setAssistantMessages] = useState<AssistantChatMessage[]>(() => [
    buildWelcomeAssistantMessage(selectedLocation.name, userProfile?.first_name),
  ]);

  useEffect(() => {
    setAssistantMessages((prev) => {
      if (prev.length === 1 && prev[0]?.id.startsWith('welcome')) {
        return [buildWelcomeAssistantMessage(selectedLocation.name, userProfile?.first_name)];
      }
      return prev;
    });
  }, [selectedLocation.name, userProfile?.first_name]);

  const { airQuality, forecast, recommendations, meta, loading, error, refresh } =
    useAirQualityData(selectedLocation, duration);

  // Sync account preferences ONLY when signed in
  useEffect(() => {
    if (!accountUserId) return;
    let active = true;
    void fetchPreferences(accountUserId)
      .then((res) => {
        if (!active) return;
        if (res.preferences.profile) {
          setUserProfile(res.preferences.profile);
          try {
            localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(res.preferences.profile));
          } catch {
            // ignore
          }
        }
      })
      .catch(() => {
        // ignore offline startup sync errors
      });
    return () => {
      active = false;
    };
  }, [accountUserId]);

  const refreshAlerts = useCallback(async () => {
    const activeId = accountUserId ?? 'guest-user';
    try {
      const res = await evaluateUserAlerts(activeId);
      setAlertEvaluations(res.evaluations);
      return res.evaluations;
    } catch {
      return [];
    }
  }, [accountUserId]);

  useEffect(() => {
    if (!loading && airQuality) {
      void refreshAlerts();
    }
  }, [accountUserId, loading, airQuality, refreshAlerts]);

  const saveUserProfile = useCallback(
    async (profile: UserProfile) => {
      const nextId = deriveAccountUserId(profile);
      setUserProfile(profile);
      setDismissedAlertIds([]);
      try {
        localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
      } catch {
        // ignore
      }
      if (!nextId) return;
      await savePreferences({
        user_id: nextId,
        profile,
        preferred_location: selectedLocation,
        activity_duration: duration,
        saved_locations: savedLocations,
      });
      try {
        const res = await evaluateUserAlerts(nextId);
        setAlertEvaluations(res.evaluations);
      } catch {
        setAlertEvaluations([]);
      }
    },
    [selectedLocation, duration, savedLocations]
  );

  const signOutProfile = useCallback(async () => {
    setUserProfile(null);
    setAlertEvaluations([]);
    setDismissedAlertIds([]);
    try {
      localStorage.removeItem(PROFILE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const dismissAlertEvaluation = useCallback((alertId: string) => {
    setDismissedAlertIds((prev) => (prev.includes(alertId) ? prev : [...prev, alertId]));
  }, []);

  const handleSetAlertEvaluations = useCallback((items: AlertEvaluationItem[]) => {
    setAlertEvaluations(items);
    setDismissedAlertIds([]);
  }, []);

  const visibleAlertEvaluations = useMemo(() => {
    return alertEvaluations.filter((item) => !dismissedAlertIds.includes(item.alert_id));
  }, [alertEvaluations, dismissedAlertIds]);

  return (
    <AppContext.Provider
      value={{
        theme,
        setTheme,
        selectedLocation,
        setSelectedLocation,
        duration,
        setDuration,
        savedLocations,
        saveLocation,
        removeLocation,
        userProfile,
        accountUserId,
        loginModalOpen,
        setLoginModalOpen,
        saveUserProfile,
        signOutProfile,
        alertEvaluations,
        visibleAlertEvaluations,
        setAlertEvaluations: handleSetAlertEvaluations,
        dismissAlertEvaluation,
        refreshAlerts,
        airQuality,
        forecast,
        recommendations,
        meta,
        loading,
        error,
        refresh,
        twoPinComparison,
        setTwoPinComparison,
        assistantMessages,
        setAssistantMessages,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProvider');
  return ctx;
}
