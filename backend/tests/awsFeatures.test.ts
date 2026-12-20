import test from 'node:test';
import assert from 'node:assert/strict';
import type { APIGatewayProxyEvent } from 'aws-lambda';
import { handler as healthHandler } from '../functions/get-health/index.js';
import { handler as preferencesHandler } from '../functions/preferences/index.js';
import { handler as alertsHandler } from '../functions/alerts/index.js';
import { askPollutionAssistant } from '../shared/aws/bedrockAssistant.js';
import {
  cleanPlaceName,
  findNearestCatalogPlace,
  reverseGeocode,
  searchLocations,
} from '../shared/clients/geocoding.js';
import { getCacheStore } from '../shared/cache/cacheStore.js';
import { evaluateAlertRules } from '../shared/services/airQualityService.js';
import { extractMentionedLocation } from '../shared/utils/locationParser.js';
import {
  buildLocationKey,
  parseHistoryDays,
  parseUserId,
  ValidationError,
} from '../shared/utils/validation.js';
import type { AirQualityBundle, AlertRule, RecommendationResult } from '../shared/types/domain.js';

function makeEvent(
  method: string,
  path: string,
  query: Record<string, string> = {},
  body?: unknown
): APIGatewayProxyEvent {
  return {
    httpMethod: method,
    path,
    queryStringParameters: query,
    body: body ? JSON.stringify(body) : null,
  } as unknown as APIGatewayProxyEvent;
}

test('parseHistoryDays and parseUserId enforce input bounds', () => {
  assert.equal(parseHistoryDays(undefined), 7);
  assert.equal(parseHistoryDays('30'), 30);
  assert.throws(() => parseHistoryDays('0'), ValidationError);
  assert.throws(() => parseHistoryDays('99'), ValidationError);

  assert.equal(parseUserId(undefined), 'default-user');
  assert.equal(parseUserId('student_01'), 'student_01');
  assert.throws(() => parseUserId('bad user!'), ValidationError);
});

test('health handler reports AWS integration readiness', async () => {
  const res = await healthHandler(makeEvent('GET', '/api/health'));
  assert.equal(res.statusCode, 200);
  const json = JSON.parse(res.body) as {
    success: boolean;
    data: { aws_integrations: Record<string, string> };
  };
  assert.equal(json.success, true);
  assert.equal(json.data.aws_integrations.dynamodb_cache, 'memory');
  assert.equal(json.data.aws_integrations.sns_alerts, 'local-fallback');
  assert.equal(json.data.aws_integrations.bedrock_assistant, 'local-fallback');
});

test('preferences handler saves and retrieves user preferences and profile cleanly', async () => {
  const saveRes = await preferencesHandler(
    makeEvent(
      'POST',
      '/api/preferences',
      {},
      {
        user_id: 'tester-1',
        profile: {
          first_name: 'Hitesh',
          last_name: 'Kumar',
          email: 'hitesh@example.com',
          mobile: '9876543210',
          auth_provider: 'form',
        },
        activity_type: 'Run',
        activity_duration: 1,
        pm25_threshold: 45,
        saved_locations: [
          { name: 'Kolkata', lat: 22.57, lon: 88.36, tag: 'Home', country: 'India' },
        ],
      }
    )
  );
  assert.equal(saveRes.statusCode, 200);

  const getRes = await preferencesHandler(
    makeEvent('GET', '/api/preferences', { user_id: 'tester-1' })
  );
  assert.equal(getRes.statusCode, 200);
  const parsed = JSON.parse(getRes.body) as {
    data: {
      preferences: {
        profile: { first_name: string; mobile: string };
        activity_type: string;
        activity_duration: number;
        pm25_threshold: number;
      };
    };
  };
  assert.equal(parsed.data.preferences.profile.first_name, 'Hitesh');
  assert.equal(parsed.data.preferences.profile.mobile, '9876543210');
  assert.equal(parsed.data.preferences.activity_type, 'Run');
  assert.equal(parsed.data.preferences.activity_duration, 1);
  assert.equal(parsed.data.preferences.pm25_threshold, 45);
});

test('alerts handler validates deletions and rejects invalid threshold', async () => {
  const badRes = await alertsHandler(
    makeEvent('POST', '/api/alerts', {}, { lat: 22.57, lon: 88.36, threshold: 2 })
  );
  assert.equal(badRes.statusCode, 400);

  const delMissing = await alertsHandler(makeEvent('DELETE', '/api/alerts', { user_id: 'tester-1' }));
  assert.equal(delMissing.statusCode, 400);

  const testLat = 26.76;
  const testLon = 83.37;
  const nowIso = new Date().toISOString();
  await getCacheStore().put({
    location_key: buildLocationKey(testLat, testLon),
    latitude: testLat,
    longitude: testLon,
    timezone: 'Asia/Kolkata',
    utc_offset_seconds: 19800,
    current: {
      pm2_5: 24.5,
      pm10: 48,
      carbon_monoxide: 220,
      nitrogen_dioxide: 14,
      sulphur_dioxide: 6,
      ozone: 42,
      us_aqi: 92,
      european_aqi: 38,
      us_aqi_category: {
        label: 'Moderate',
        range: '51-100',
        level: 'moderate',
        guidance: 'Moderate air quality.',
      },
      measured_at: nowIso,
    },
    weather: {
      temperature_2m: 22,
      relative_humidity_2m: 48,
      precipitation: 0,
      wind_speed_10m: 8,
      wind_direction_10m: 140,
      uv_index: 3,
      time: nowIso,
    },
    hourly: [
      {
        time: new Date(Date.now() + 19800 * 1000).toISOString().slice(0, 11) + '06:00',
        pm2_5: 19,
        pm10: 36,
        carbon_monoxide: 200,
        nitrogen_dioxide: 11,
        sulphur_dioxide: 4,
        ozone: 42,
        us_aqi: 68,
        european_aqi: 28,
        temperature_2m: 18,
        wind_speed_10m: 9,
        precipitation: 0,
      },
      {
        time: new Date(Date.now() + 19800 * 1000 + 86400 * 1000).toISOString().slice(0, 11) + '07:00',
        pm2_5: 18,
        pm10: 34,
        carbon_monoxide: 190,
        nitrogen_dioxide: 10,
        sulphur_dioxide: 4,
        ozone: 41,
        us_aqi: 65,
        european_aqi: 26,
        temperature_2m: 19,
        wind_speed_10m: 10,
        precipitation: 0,
      },
    ],
    source: 'Offline test cache',
    data_type: 'model_forecast',
    fetched_at: nowIso,
    expires_at: Math.floor(Date.now() / 1000) + 600,
  });

  const sampleRules: AlertRule[] = [
    {
      alert_id: 'rule-walk-below',
      user_id: 'tester-1',
      location_name: 'Gorakhpur',
      activity_name: 'Morning Walk',
      lat: testLat,
      lon: testLon,
      pollutant: 'us_aqi',
      condition: 'below',
      threshold: 150,
      notification_destination: 'ananya@example.com',
      mobile_destination: '9876543210',
      enabled: true,
      created_at: nowIso,
    },
    {
      alert_id: 'rule-jog-high',
      user_id: 'tester-1',
      location_name: 'Gorakhpur',
      activity_name: 'Jogging',
      lat: testLat,
      lon: testLon,
      pollutant: 'us_aqi',
      condition: 'above',
      threshold: 150,
      notification_destination: 'ananya@example.com',
      enabled: true,
      created_at: nowIso,
    },
    {
      alert_id: 'rule-slot-walk',
      user_id: 'tester-1',
      location_name: 'Gorakhpur',
      activity_name: 'Slot Walk',
      time_window_start: '06:00',
      time_window_end: '09:00',
      lat: testLat,
      lon: testLon,
      pollutant: 'us_aqi',
      condition: 'below',
      threshold: 120,
      notification_destination: 'ananya@example.com',
      mobile_destination: '9876543210',
      enabled: true,
      created_at: nowIso,
    },
  ];

  const evals = await evaluateAlertRules(sampleRules);
  assert.equal(evals.length, 3);
  assert.equal(evals[0]?.triggered, true);
  assert.equal(evals[0]?.condition, 'below');
  assert.equal(evals[0]?.activity_name, 'Morning Walk');
  assert.ok(evals[0]?.preview_text?.includes('Right Time Alert'));
  assert.ok(evals[0]?.message.includes('Right time for Morning Walk'));
  assert.equal(evals[1]?.triggered, false);
  assert.equal(evals[2]?.triggered, true);
  assert.equal(evals[2]?.time_window_start, '06:00');
  assert.equal(evals[2]?.time_window_end, '09:00');
  assert.ok((evals[2]?.matched_slot_hours?.length ?? 0) >= 1);

  const softRes = await askPollutionAssistant({
    question: 'Can parents send children outside to play right now?',
    locationName: 'Gorakhpur',
    bundle: {
      location_key: buildLocationKey(testLat, testLon),
      latitude: testLat,
      longitude: testLon,
      timezone: 'Asia/Kolkata',
      utc_offset_seconds: 19800,
      current: {
        pm2_5: 18,
        pm10: 32,
        carbon_monoxide: 180,
        nitrogen_dioxide: 10,
        sulphur_dioxide: 4,
        ozone: 40,
        us_aqi: 64,
        european_aqi: 28,
        us_aqi_category: {
          label: 'Moderate',
          range: '51-100',
          level: 'moderate',
          guidance: 'Moderate.',
        },
        measured_at: nowIso,
      },
      weather: {
        temperature_2m: 23,
        relative_humidity_2m: 44,
        precipitation: 0,
        wind_speed_10m: 9,
        wind_direction_10m: 90,
        time: nowIso,
      },
      hourly: [],
      source: 'Offline test cache',
      data_type: 'model_forecast',
      fetched_at: nowIso,
      expires_at: Math.floor(Date.now() / 1000) + 600,
    },
    recommendations: {
      location: 'Gorakhpur',
      duration_hours: 2,
      evaluated_hours: 24,
      baseline_24h_avg_pm25: 25,
      recommendations: [],
      disclaimer: 'Guide only',
      limitations: [],
    },
    trendInsight: {
      direction: 'Stable',
      change_percent: 0,
      peak_hour: nowIso,
      peak_pm25: 18,
      lowest_hour: nowIso,
      lowest_pm25: 18,
      spike_hours: [],
      summary: 'Steady air.',
    },
    userName: 'Ananya',
  });
  assert.ok(/\p{Extended_Pictographic}/u.test(softRes.answer));
  assert.ok(softRes.answer.includes('Ananya'));

  const cmpEnRes = await askPollutionAssistant({
    question: 'Compare Location A and Location B from 12:00 PM to 2:00 PM',
    locationName: 'Delhi',
    bundle: {
      location_key: buildLocationKey(testLat, testLon),
      latitude: testLat,
      longitude: testLon,
      timezone: 'Asia/Kolkata',
      utc_offset_seconds: 19800,
      current: {
        pm2_5: 90,
        pm10: 140,
        carbon_monoxide: 220,
        nitrogen_dioxide: 20,
        sulphur_dioxide: 6,
        ozone: 35,
        us_aqi: 170,
        european_aqi: 60,
        us_aqi_category: { label: 'Unhealthy', range: '151-200', level: 'unhealthy', guidance: 'Limit.' },
        measured_at: nowIso,
      },
      weather: { temperature_2m: 20, relative_humidity_2m: 50, precipitation: 0, wind_speed_10m: 6, wind_direction_10m: 120, time: nowIso },
      hourly: [],
      source: 'Offline test cache',
      data_type: 'model_forecast',
      fetched_at: nowIso,
      expires_at: Math.floor(Date.now() / 1000) + 600,
    },
    recommendations: { location: 'Delhi', duration_hours: 2, evaluated_hours: 24, baseline_24h_avg_pm25: 90, recommendations: [], disclaimer: 'Guide only', limitations: [] },
    trendInsight: { direction: 'Stable', change_percent: 0, peak_hour: nowIso, peak_pm25: 90, lowest_hour: nowIso, lowest_pm25: 75, spike_hours: [], summary: 'Steady.' },
    userName: 'Ananya',
    comparisonContext: {
      pinA: { name: 'Connaught Place', estimatedAqi: 210, rangeLow: 185, rangeHigh: 235, nearestDistanceKm: 0.2, nearestAgeHours: 0.1, confidencePct: 91, tier: 'VERIFIED', projectedAvgAqi: 185, projectedPeakAqi: 195 },
      pinB: { name: 'Outskirts Park', estimatedAqi: 189, rangeLow: 89, rangeHigh: 289, nearestDistanceKm: 8.0, nearestAgeHours: 4.0, confidencePct: 2, tier: 'UNVERIFIED', projectedAvgAqi: 180, projectedPeakAqi: 210 },
      timeMode: 'slot',
      windowLabel: '12:00 PM – 2:00 PM',
      winnerId: 'pin-a',
      verdictHeadline: 'Connaught Place is cleaner and more reliable for 12:00 PM – 2:00 PM.',
    },
  });
  assert.ok(cmpEnRes.answer.includes('Connaught Place'));
  assert.ok(cmpEnRes.answer.includes('12:00 PM – 2:00 PM'));
  assert.ok(cmpEnRes.answer.includes('91%'));

  const cmpHiRes = await askPollutionAssistant({
    question: 'दोनों लोकेशन में से कहाँ हवा साफ और भरोसेमंद है?',
    locationName: 'Delhi',
    language: 'hi',
    bundle: {
      location_key: buildLocationKey(testLat, testLon),
      latitude: testLat,
      longitude: testLon,
      timezone: 'Asia/Kolkata',
      utc_offset_seconds: 19800,
      current: {
        pm2_5: 90, pm10: 140, carbon_monoxide: 220, nitrogen_dioxide: 20, sulphur_dioxide: 6, ozone: 35, us_aqi: 170, european_aqi: 60,
        us_aqi_category: { label: 'Unhealthy', range: '151-200', level: 'unhealthy', guidance: 'Limit.' },
        measured_at: nowIso,
      },
      weather: { temperature_2m: 20, relative_humidity_2m: 50, precipitation: 0, wind_speed_10m: 6, wind_direction_10m: 120, time: nowIso },
      hourly: [],
      source: 'Offline test cache',
      data_type: 'model_forecast',
      fetched_at: nowIso,
      expires_at: Math.floor(Date.now() / 1000) + 600,
    },
    recommendations: { location: 'Delhi', duration_hours: 2, evaluated_hours: 24, baseline_24h_avg_pm25: 90, recommendations: [], disclaimer: 'Guide only', limitations: [] },
    trendInsight: { direction: 'Stable', change_percent: 0, peak_hour: nowIso, peak_pm25: 90, lowest_hour: nowIso, lowest_pm25: 75, spike_hours: [], summary: 'Steady.' },
    comparisonContext: {
      pinA: { name: 'Connaught Place', estimatedAqi: 210, rangeLow: 185, rangeHigh: 235, nearestDistanceKm: 0.2, nearestAgeHours: 0.1, confidencePct: 91, tier: 'VERIFIED', projectedAvgAqi: 185, projectedPeakAqi: 195 },
      pinB: { name: 'Outskirts Park', estimatedAqi: 189, rangeLow: 89, rangeHigh: 289, nearestDistanceKm: 8.0, nearestAgeHours: 4.0, confidencePct: 2, tier: 'UNVERIFIED', projectedAvgAqi: 180, projectedPeakAqi: 210 },
      timeMode: 'slot',
      windowLabel: '12:00 PM – 2:00 PM',
      winnerId: 'pin-a',
      verdictHeadline: 'Connaught Place is cleaner.',
    },
  });
  assert.ok(cmpHiRes.answer.includes('Connaught Place'));
  assert.ok(cmpHiRes.answer.includes('भरोसेमंद'));

  assert.equal(
    extractMentionedLocation('What is the forecast of Delhi?', [], 'Bergama'),
    'Delhi'
  );
  assert.equal(
    extractMentionedLocation('दिल्ली का मौसम कैसा है?', [], 'Bergama'),
    'Delhi'
  );
  assert.equal(
    extractMentionedLocation('Delhi vs Bergama air quality', [], 'Bergama'),
    'Delhi'
  );
  assert.equal(
    extractMentionedLocation('Can children play outside in winter for 2 hours?', [], 'Bergama'),
    null
  );
  assert.equal(
    extractMentionedLocation(
      'Can kids play outside there?',
      [{ role: 'user', text: 'What is the forecast of Tokyo?' }],
      'Bergama'
    ),
    'Tokyo'
  );
  assert.equal(extractMentionedLocation('mirzapur', [], 'Kolkata'), 'Mirzapur');
  assert.equal(extractMentionedLocation('what is mirzapur aqi', [], 'Kolkata'), 'Mirzapur');
  assert.equal(extractMentionedLocation('pragadva', [], 'Kolkata'), 'Pragadva');
  assert.equal(cleanPlaceName('Mirzāpur'), 'Mirzapur');
  assert.equal(cleanPlaceName('Mainpuri district'), 'Mainpuri District');
  assert.equal(cleanPlaceName('bargadwa'), 'Bargadwa');
});

test('grounded pollution assistant answers strictly from live context', async () => {
  const bundle: AirQualityBundle = {
    location_key: '22.57_88.36',
    latitude: 22.57,
    longitude: 88.36,
    timezone: 'Asia/Kolkata',
    utc_offset_seconds: 19800,
    current: {
      pm2_5: 42.5,
      pm10: 78.0,
      carbon_monoxide: 410,
      nitrogen_dioxide: 24,
      sulphur_dioxide: 10,
      ozone: 48,
      us_aqi: 118,
      european_aqi: 62,
      us_aqi_category: {
        label: 'Unhealthy for Sensitive Groups',
        range: '101–150',
        level: 'sensitive',
        guidance: 'Sensitive groups should prefer lower-pollution time windows.',
      },
      measured_at: '2026-12-17T10:00',
    },
    weather: {
      temperature_2m: 24.5,
      relative_humidity_2m: 58,
      precipitation: 0,
      wind_speed_10m: 5.4,
      wind_direction_10m: 310,
      time: '2026-12-17T10:00',
    },
    hourly: [],
    source: 'Open-Meteo Air Quality & Weather APIs',
    data_type: 'model_forecast',
    fetched_at: '2026-12-17T10:00:00Z',
    expires_at: 9999999999,
  };

  const recommendations: RecommendationResult = {
    location: 'Kolkata',
    duration_hours: 2,
    evaluated_hours: 24,
    baseline_24h_avg_pm25: 50,
    recommendations: [
      {
        rank: 1,
        start: '2026-12-17T14:00',
        end: '2026-12-17T16:00',
        duration_hours: 2,
        average_pm25: 28.0,
        average_pm10: 48.0,
        average_us_aqi: 84,
        percent_better_than_avg: 44,
        wind_speed_avg: 11.2,
        precipitation_max: 0,
        reason: 'Lowest predicted average PM2.5',
        confidence: 'High',
      },
    ],
    disclaimer: 'Relative forecast comparison only.',
    limitations: [],
  };

  const response = await askPollutionAssistant({
    question: 'When is the best window to go cycling?',
    locationName: 'Kolkata',
    bundle,
    recommendations,
    trendInsight: {
      direction: 'Falling',
      change_percent: -18,
      peak_hour: '2026-12-17T08:00',
      peak_pm25: 62,
      lowest_hour: '2026-12-17T15:00',
      lowest_pm25: 26,
      spike_hours: [],
      summary: 'PM2.5 is projected to ease across the day.',
    },
  });

  assert.equal(response.provider, 'grounded-local-engine');
  assert.equal(response.language, 'en');
  assert.match(response.answer, /2:00 PM to 4:00 PM/);
  assert.match(response.answer, /28\.0/);
  assert.match(response.disclaimer, /not medical advice/i);

  const hindiResponse = await askPollutionAssistant({
    question: 'आज बाहर टहलने के लिए सबसे साफ समय कब है?',
    locationName: 'Kolkata',
    bundle,
    recommendations,
    trendInsight: {
      direction: 'Falling',
      change_percent: -18,
      peak_hour: '2026-12-17T08:00',
      peak_pm25: 62,
      lowest_hour: '2026-12-17T15:00',
      lowest_pm25: 26,
      spike_hours: [],
      summary: 'PM2.5 is projected to ease across the day.',
    },
  });

  assert.equal(hindiResponse.language, 'hi');
  assert.match(hindiResponse.answer, /[\u0900-\u097F]/);
  assert.match(hindiResponse.answer, /2:00 PM से 4:00 PM/);

  const partyResponse = await askPollutionAssistant({
    question: 'Is it good for an outdoor rooftop party tonight?',
    locationName: 'Kolkata',
    bundle,
    recommendations,
    trendInsight: {
      direction: 'Falling',
      change_percent: -18,
      peak_hour: '2026-12-17T08:00',
      peak_pm25: 62,
      lowest_hour: '2026-12-17T15:00',
      lowest_pm25: 26,
      spike_hours: [],
      summary: 'PM2.5 is projected to ease across the day.',
    },
  });
  assert.match(partyResponse.answer, /party|gathering/i);

  const elderHindiResponse = await askPollutionAssistant({
    question: 'क्या बुजुर्ग लोग आज टहलने जा सकते हैं?',
    locationName: 'Kolkata',
    bundle,
    recommendations,
    trendInsight: {
      direction: 'Falling',
      change_percent: -18,
      peak_hour: '2026-12-17T08:00',
      peak_pm25: 62,
      lowest_hour: '2026-12-17T15:00',
      lowest_pm25: 26,
      spike_hours: [],
      summary: 'PM2.5 is projected to ease across the day.',
    },
  });
  assert.equal(elderHindiResponse.language, 'hi');
  assert.match(elderHindiResponse.answer, /बुजुर्ग/);
});

test('reverseGeocode and alias search resolve (26.80, 83.35) and bargatva cleanly to Bargadwa', async () => {
  const nearest = findNearestCatalogPlace(26.8, 83.35, 250);
  assert.ok(nearest);
  assert.equal(nearest.place.name, 'Bargadwa');
  assert.ok(nearest.distanceKm < 1);

  const reversed = await reverseGeocode(26.8, 83.35);
  assert.equal(reversed.name, 'Bargadwa');
  assert.equal(reversed.lat, 26.8);
  assert.equal(reversed.lon, 83.35);

  const matches = await searchLocations('bargatva');
  assert.ok(matches.some((loc) => loc.name === 'Bargadwa'));
});
