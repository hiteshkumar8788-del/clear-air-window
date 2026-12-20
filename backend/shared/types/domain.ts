export interface LocationPoint {
  name: string;
  country?: string;
  admin1?: string;
  lat: number;
  lon: number;
  timezone?: string;
}

export interface UsAqiCategory {
  label:
    | 'Good'
    | 'Moderate'
    | 'Unhealthy for Sensitive Groups'
    | 'Unhealthy'
    | 'Very Unhealthy'
    | 'Hazardous'
    | 'Unavailable';
  range: string;
  level: 'good' | 'moderate' | 'sensitive' | 'unhealthy' | 'very_unhealthy' | 'hazardous' | 'unknown';
  guidance: string;
}

export interface CurrentAirQuality {
  pm2_5: number | null;
  pm10: number | null;
  carbon_monoxide: number | null;
  nitrogen_dioxide: number | null;
  sulphur_dioxide: number | null;
  ozone: number | null;
  us_aqi: number | null;
  european_aqi: number | null;
  us_aqi_category: UsAqiCategory;
  measured_at: string;
}

export interface WeatherSnapshot {
  temperature_2m: number | null;
  relative_humidity_2m: number | null;
  precipitation: number | null;
  wind_speed_10m: number | null;
  wind_direction_10m: number | null;
  uv_index?: number | null;
  time: string;
}

export interface HourlyForecastPoint {
  time: string;
  pm2_5: number | null;
  pm10: number | null;
  carbon_monoxide: number | null;
  nitrogen_dioxide: number | null;
  sulphur_dioxide: number | null;
  ozone: number | null;
  us_aqi: number | null;
  european_aqi: number | null;
  temperature_2m: number | null;
  wind_speed_10m: number | null;
  precipitation: number | null;
}

export interface AirQualityBundle {
  location_key: string;
  latitude: number;
  longitude: number;
  timezone: string;
  utc_offset_seconds: number;
  current: CurrentAirQuality;
  weather: WeatherSnapshot;
  hourly: HourlyForecastPoint[];
  source: string;
  data_type: 'model_forecast';
  fetched_at: string;
  expires_at: number;
}

export interface TimeWindowRecommendation {
  rank: number;
  start: string;
  end: string;
  duration_hours: number;
  average_pm25: number;
  average_pm10: number | null;
  average_us_aqi: number | null;
  percent_better_than_avg: number;
  wind_speed_avg: number | null;
  precipitation_max: number | null;
  reason: string;
  confidence: 'High' | 'Medium';
}

export interface RecommendationResult {
  location: string;
  duration_hours: number;
  evaluated_hours: number;
  baseline_24h_avg_pm25: number | null;
  recommendations: TimeWindowRecommendation[];
  disclaimer: string;
  limitations: string[];
}

export interface CpcbStationReading {
  id: string;
  station_name: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
  pollutant_id: string;
  pollutant_avg: number | null;
  last_update: string;
  source: 'CPCB / data.gov.in';
  data_type: 'station_observation';
}

export interface ApiMeta {
  source: string;
  data_type: 'model_forecast' | 'station_observation' | 'geocoding' | 'historical_model_estimate' | 'system';
  aqi_methodology?: string;
  fetched_at: string;
  cache_hit: boolean;
  stale: boolean;
}

export interface SavedLocation extends LocationPoint {
  id: string;
  tag: 'Home' | 'College' | 'Office' | 'Favourite';
}

export type ActivityType = 'Walk' | 'Run' | 'Cycle' | 'Outdoor';

export interface UserProfile {
  first_name: string;
  last_name: string;
  email: string;
  mobile?: string;
  auth_provider: 'form' | 'google';
}

export interface UserPreferences {
  user_id: string;
  profile?: UserProfile | null;
  preferred_location: LocationPoint | null;
  activity_type: ActivityType;
  activity_duration: 1 | 2 | 3;
  pm25_threshold: number;
  saved_locations: SavedLocation[];
  updated_at: string;
}

export type AlertPollutant = 'pm2_5' | 'pm10' | 'us_aqi';
export type AlertCondition = 'below' | 'above';

export interface AlertRule {
  alert_id: string;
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
  enabled: boolean;
  notification_destination: string;
  mobile_destination?: string;
  sns_subscription_arn?: string | null;
  sms_subscription_arn?: string | null;
  last_triggered_at?: string | null;
  created_at: string;
}

export interface AlertEvaluationItem {
  alert_id: string;
  location_name: string;
  activity_name?: string;
  time_window_start?: string;
  time_window_end?: string;
  matched_slot_hours?: string[];
  pollutant: AlertPollutant;
  condition: AlertCondition;
  threshold: number;
  current_value: number | null;
  triggered: boolean;
  sns_published: boolean;
  sms_published?: boolean;
  email_published?: boolean;
  email_provider?: 'gmail-smtp' | 'amazon-sns' | 'local';
  sms_provider?: 'amazon-sns' | 'local';
  delivery_note?: string;
  message: string;
  preview_text?: string;
}

export interface HistoricalDailyAverage {
  date: string;
  avg_pm25: number | null;
  avg_pm10: number | null;
  avg_us_aqi: number | null;
  max_pm25: number | null;
}

export interface HistoricalHourlyPoint {
  time: string;
  pm2_5: number | null;
  pm10: number | null;
  us_aqi: number | null;
}

export interface HistoricalTrendsResult {
  location: LocationPoint;
  days: number;
  overall_avg_pm25: number | null;
  overall_avg_pm10: number | null;
  weekly_trend: 'Rising' | 'Falling' | 'Stable' | 'Unknown';
  comparison_note: string;
  daily_averages: HistoricalDailyAverage[];
  hourly: HistoricalHourlyPoint[];
}

export interface ComparisonPinSnapshot {
  name: string;
  estimatedAqi: number;
  rangeLow: number;
  rangeHigh: number;
  nearestDistanceKm: number;
  nearestAgeHours: number;
  confidencePct: number;
  tier: 'VERIFIED' | 'ESTIMATED' | 'UNVERIFIED';
  projectedAvgAqi?: number;
  projectedPeakAqi?: number;
  historicalAvgAqi?: number;
}

export interface TwoPinComparisonSnapshot {
  pinA: ComparisonPinSnapshot;
  pinB: ComparisonPinSnapshot;
  timeMode: 'now' | 'slot';
  windowLabel: string;
  winnerId: 'pin-a' | 'pin-b' | null;
  verdictHeadline: string;
}

export interface AssistantResponse {
  answer: string;
  language: 'en' | 'hi';
  provider: 'amazon-bedrock' | 'grounded-local-engine';
  model_id: string;
  grounded_facts: string[];
  disclaimer: string;
  resolved_location?: LocationPoint;
}
