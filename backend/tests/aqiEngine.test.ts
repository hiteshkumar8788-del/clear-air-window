import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateLocation,
  pm25ToIndiaAQI,
  rankLocations,
  recommendClearWindows,
  type StationReading,
  type TargetLocation,
} from '../../frontend/src/lib/aqiEngine.js';

function offsetPoint(lat: number, lng: number, distanceKm: number, bearingDeg: number) {
  const R = 6371;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lng * Math.PI) / 180;
  const d = distanceKm / R;
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
  return {
    lat: (lat2 * 180) / Math.PI,
    lng: (lon2 * 180) / Math.PI,
  };
}

test('pm25ToIndiaAQI converts CPCB breakpoints accurately', () => {
  assert.equal(pm25ToIndiaAQI(0), 0);
  assert.equal(pm25ToIndiaAQI(30), 50);
  assert.equal(pm25ToIndiaAQI(60), 100);
  assert.equal(pm25ToIndiaAQI(90), 200);
  assert.equal(pm25ToIndiaAQI(120), 300);
  assert.equal(pm25ToIndiaAQI(250), 400);
  assert.equal(pm25ToIndiaAQI(420), 500);
});

test('3-location winter smog uncertainty test: Location 1 (244) beats Location 3 (255) and Location 2 (289)', () => {
  const nowMs = Date.UTC(2026, 11, 20, 11, 30, 0); // 17:00 IST
  const fourHoursAgoMs = nowMs - 4 * 3_600_000; // 13:00 IST

  const location1: TargetLocation = {
    id: 'loc-1',
    name: 'Location 1 (Near & Live)',
    location: { lat: 28.6139, lng: 77.209 },
  };
  const location3: TargetLocation = {
    id: 'loc-3',
    name: 'Location 3 (Nearby Disagreement)',
    location: offsetPoint(28.6139, 77.209, 24, 45),
  };
  const location2: TargetLocation = {
    id: 'loc-2',
    name: 'Location 2 (Far & Stale Trap)',
    location: offsetPoint(28.6139, 77.209, 24, 225),
  };

  // All live stations (<= 1h) grew +35% since 13:00 IST so R_drift = 1.35
  const stations: StationReading[] = [
    {
      id: 'st-1',
      name: 'Station 1',
      location: offsetPoint(location1.location.lat, location1.location.lng, 0.2, 45),
      aqi: 220,
      timestampMs: nowMs - 5 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 220 / 1.35 }],
    },
    {
      id: 'st-3a',
      name: 'Station 3A',
      location: offsetPoint(location3.location.lat, location3.location.lng, 1.5, 300),
      aqi: 170,
      timestampMs: nowMs - 20 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 170 / 1.35 }],
    },
    {
      id: 'st-3b',
      name: 'Station 3B',
      location: offsetPoint(location3.location.lat, location3.location.lng, 2.0, 90),
      aqi: 230,
      timestampMs: nowMs - 30 * 60_000,
      history: [{ timestampMs: fourHoursAgoMs, aqi: 230 / 1.35 }],
    },
    {
      id: 'st-2',
      name: 'Station 2 (5+ km Far & Stale)',
      location: offsetPoint(location2.location.lat, location2.location.lng, 8.0, 210),
      aqi: 140,
      timestampMs: nowMs - 4 * 3_600_000,
    },
  ];

  // Safety Mode ON (default z = 1.28 + Hard Gate)
  const ranked = rankLocations([location2, location3, location1], stations, nowMs);

  assert.equal(ranked[0].target.id, 'loc-1');
  assert.equal(ranked[0].estimatedAqi, 220);
  assert.equal(ranked[0].rangeLow, 196);
  assert.equal(ranked[0].rangeHigh, 244);
  assert.equal(ranked[0].confidencePct, 91);
  assert.equal(ranked[0].tier, 'VERIFIED');
  assert.equal(ranked[0].riskScore, 244);

  assert.equal(ranked[1].target.id, 'loc-3');
  assert.equal(ranked[1].estimatedAqi, 191);
  assert.equal(ranked[1].rangeLow, 128);
  assert.equal(ranked[1].rangeHigh, 255);
  assert.equal(ranked[1].confidencePct, 54);
  assert.equal(ranked[1].tier, 'ESTIMATED');
  assert.equal(ranked[1].riskScore, 255);

  assert.equal(ranked[2].target.id, 'loc-2');
  assert.equal(ranked[2].estimatedAqi, 189);
  assert.equal(ranked[2].rangeLow, 89);
  assert.equal(ranked[2].rangeHigh, 289);
  assert.equal(ranked[2].confidencePct, 2);
  assert.equal(ranked[2].tier, 'UNVERIFIED');
  assert.equal(ranked[2].riskScore, 289);

  // Best-Guess Mean toggle (z = 0, no Hard Gate): Location 2 rises to #1 on naive mean (189 < 191 < 220)
  const naiveRanked = rankLocations([location2, location3, location1], stations, nowMs, {
    zScore: 0,
    enforceHardGate: false,
  });
  assert.equal(naiveRanked[0].target.id, 'loc-2');
  assert.equal(naiveRanked[0].riskScore, 189);

  // 5 km station distance test (Location 2 at 5.0 km vs Location 1 at 0.2 km)
  const st5km: StationReading[] = [
    stations[0],
    {
      ...stations[3],
      location: offsetPoint(location2.location.lat, location2.location.lng, 5.0, 210),
    },
  ];
  const twoLocRanked = rankLocations([location2, location1], st5km, nowMs);
  assert.equal(twoLocRanked[0].target.id, 'loc-1');
  assert.equal(twoLocRanked[1].nearestDistanceKm, 5);
  assert.equal(twoLocRanked[1].tier, 'UNVERIFIED');

  // Verify general clear window recommendation identifies afternoon trough (14:00 - 16:00)
  const eval1 = evaluateLocation(location1, stations, nowMs);
  const slots = recommendClearWindows(eval1, nowMs, undefined, { nowHourOverride: 17 });
  assert.equal(slots[0].startHour, 14);
});
