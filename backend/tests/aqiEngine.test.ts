import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WINTER_DIURNAL_CURVE,
  computeRegionalDrift,
  evaluateCustomTimeSlot,
  evaluateLocation,
  findBestLocationAndWindow,
  pm25ToIndiaAQI,
  rankLocations,
  rankLocationsForTimeSlot,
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

test('T1: Smog Trap Ordering — Location 1 (244) beats Location 3 (255) and Location 2 (289)', () => {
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
      name: 'Station 2 (Far & Stale)',
      location: offsetPoint(location2.location.lat, location2.location.lng, 8.0, 210),
      aqi: 140,
      timestampMs: nowMs - 4 * 3_600_000,
    },
  ];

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

  // Best-Guess Mean toggle (z = 0, no Hard Gate): Location 2 rises to #1 (189 < 191 < 220)
  const naiveRanked = rankLocations([location2, location3, location1], stations, nowMs, {
    zScore: 0,
    enforceHardGate: false,
  });
  assert.equal(naiveRanked[0].target.id, 'loc-2');
  assert.equal(naiveRanked[0].riskScore, 189);

  // Unified joint solver selects afternoon slot (14:00-16:00) and picks loc-1 at 12:00 IST same-day
  const joint17 = findBestLocationAndWindow([location2, location3, location1], stations, nowMs, undefined, {
    nowHourOverride: 17,
  });
  assert.equal(joint17.optimal?.bestSlot.startHour, 14);
  assert.ok(joint17.ranked.every((r) => r.evaluation.target.id !== 'loc-2' || joint17.ranked.indexOf(r) > 0));

  const joint12 = findBestLocationAndWindow([location2, location3, location1], stations, nowMs, undefined, {
    nowHourOverride: 12,
  });
  assert.equal(joint12.optimal?.evaluation.target.id, 'loc-1');
  assert.equal(joint12.optimal?.bestSlot.startHour, 14);
  assert.equal(joint12.optimal?.jointRiskScore, 240);
});

test('T2 & T3: Hard Gate blocks UNVERIFIED when VERIFIED <= 300, and releases when VERIFIED > 300', () => {
  const nowMs = Date.UTC(2026, 11, 20, 11, 30, 0);
  const locVerified: TargetLocation = {
    id: 'loc-v',
    name: 'Verified Location',
    location: { lat: 26.8, lng: 83.35 },
  };
  const locUnverified: TargetLocation = {
    id: 'loc-u',
    name: 'Unverified Distant Location',
    location: offsetPoint(26.8, 83.35, 25, 90),
  };

  // T2: Verified ~260 (raw ~235, near) vs Unverified ~240 (raw 135, 8 km, 4 hr)
  const stationsT2: StationReading[] = [
    {
      id: 'st-v',
      name: 'Near Station',
      location: offsetPoint(locVerified.location.lat, locVerified.location.lng, 0.2, 0),
      aqi: 235,
      timestampMs: nowMs - 5 * 60_000,
    },
    {
      id: 'st-u',
      name: 'Far Stale Station',
      location: offsetPoint(locUnverified.location.lat, locUnverified.location.lng, 8.0, 0),
      aqi: 120,
      timestampMs: nowMs - 4 * 3_600_000,
    },
  ];

  const evalVT2 = evaluateLocation(locVerified, stationsT2, nowMs, { nowHourOverride: 17 });
  const evalUT2 = evaluateLocation(locUnverified, stationsT2, nowMs, { nowHourOverride: 17 });
  assert.equal(evalVT2.tier, 'VERIFIED');
  assert.ok(evalVT2.riskScore <= 300);
  assert.equal(evalUT2.tier, 'UNVERIFIED');
  assert.ok(evalUT2.riskScore < evalVT2.riskScore); // Unverified ceiling lower, yet Hard Gate blocks it

  const rankedT2 = rankLocations([locUnverified, locVerified], stationsT2, nowMs, { nowHourOverride: 17 });
  assert.equal(rankedT2[0].target.id, 'loc-v');

  // T3: Verified > 300 (raw 320 -> RiskScore 344) releases Hard Gate so lower-risk Unverified can lead
  const stationsT3: StationReading[] = [
    { ...stationsT2[0], aqi: 320 },
    stationsT2[1],
  ];
  const evalVT3 = evaluateLocation(locVerified, stationsT3, nowMs, { nowHourOverride: 17 });
  assert.ok(evalVT3.riskScore > 300);
  const rankedT3 = rankLocations([locVerified, locUnverified], stationsT3, nowMs, { nowHourOverride: 17 });
  assert.equal(rankedT3[0].target.id, 'loc-u');
});

test('T4: Sensor disagreement variance widens sigma and RiskScore vs agreeing sensors', () => {
  const nowMs = Date.UTC(2026, 11, 20, 11, 30, 0);
  const target: TargetLocation = {
    id: 'loc-disagree',
    name: 'Dual Sensor Target',
    location: { lat: 25.1449, lng: 82.5653 },
  };
  const p1 = offsetPoint(target.location.lat, target.location.lng, 1.5, 0);
  const p2 = offsetPoint(target.location.lat, target.location.lng, 1.5, 180);

  const disagree = evaluateLocation(
    target,
    [
      { id: 's1', name: 'S1', location: p1, aqi: 170, timestampMs: nowMs - 15 * 60_000 },
      { id: 's2', name: 'S2', location: p2, aqi: 230, timestampMs: nowMs - 15 * 60_000 },
    ],
    nowMs
  );
  const agree = evaluateLocation(
    target,
    [
      { id: 's1', name: 'S1', location: p1, aqi: 200, timestampMs: nowMs - 15 * 60_000 },
      { id: 's2', name: 'S2', location: p2, aqi: 200, timestampMs: nowMs - 15 * 60_000 },
    ],
    nowMs
  );

  assert.equal(disagree.estimatedAqi, 200);
  assert.equal(agree.estimatedAqi, 200);
  assert.ok(disagree.sigmaAqi > agree.sigmaAqi);
  assert.ok(disagree.riskScore > agree.riskScore);
});

test('T5: Diurnal fallback activates when zero live historical stations exist', () => {
  const nowMs = Date.UTC(2026, 11, 20, 11, 30, 0); // nowHourOverride = 17, 4h earlier = 13
  const staleMs = nowMs - 4 * 3_600_000;
  const drift = computeRegionalDrift(staleMs, nowMs, [], 17);
  const expected = Math.max(0.4, Math.min(2.5, WINTER_DIURNAL_CURVE[17] / WINTER_DIURNAL_CURVE[13]));
  assert.equal(drift.source, 'DIURNAL_PRIOR');
  assert.ok(Math.abs(drift.ratio - expected) < 1e-9);
});

test('T6 & Model 2 Proof: Window ranking at 12:00 IST matches (240 vs 321 vs 403) and flags after-sunset slots when daylight-only', () => {
  const nowMs = Date.UTC(2026, 11, 20, 6, 30, 0); // 12:00 IST
  const target: TargetLocation = {
    id: 'loc-daylight',
    name: 'Daylight Target',
    location: { lat: 28.6139, lng: 77.209 },
    hasNightLighting: false,
  };
  const eval1 = evaluateLocation(
    target,
    [
      {
        id: 'st-1',
        name: 'Near Live',
        location: offsetPoint(target.location.lat, target.location.lng, 0.2, 45),
        aqi: 220,
        timestampMs: nowMs - 5 * 60_000,
      },
    ],
    nowMs,
    { nowHourOverride: 12 }
  );

  const slots = recommendClearWindows(eval1, nowMs, undefined, { nowHourOverride: 12 });
  const slot14 = slots.find((s) => s.startHour === 14)!;
  const slot16 = slots.find((s) => s.startHour === 16)!;
  const slot18 = slots.find((s) => s.startHour === 18)!;

  assert.equal(slot14.projectedAqi, 204);
  assert.equal(slot14.projectedRiskScore, 240);
  assert.equal(slot14.playable, true);

  assert.equal(slot16.projectedAqi, 275);
  assert.ok(Math.abs(slot16.projectedRiskScore - 321) <= 1); // 320.49 exact unrounded vs 321 in rounded hand table
  assert.equal(slot16.playable, true);

  assert.equal(slot18.projectedAqi, 350);
  assert.equal(slot18.projectedRiskScore, 403);
  assert.equal(slot18.playable, false);
  assert.equal(slots[0].startHour, 14);
  assert.equal(slots[slots.length - 1].startHour, 18); // Dark evening slot ranked last
});

test('Custom Time Slot comparison supports 12:00 PM–2:00 PM and 12:00 PM–4:00 PM with historical records and hard reliability gate', () => {
  const nowMs = Date.UTC(2026, 11, 20, 4, 30, 0); // 10:00 IST
  const pinA: TargetLocation = {
    id: 'pin-a',
    name: 'Location A',
    location: { lat: 28.6139, lng: 77.209 },
  };
  const pinB: TargetLocation = {
    id: 'pin-b',
    name: 'Location B',
    location: offsetPoint(28.6139, 77.209, 25, 225),
  };

  const stations: StationReading[] = [
    {
      id: 'st-a',
      name: 'Central Monitor',
      location: offsetPoint(pinA.location.lat, pinA.location.lng, 0.25, 40),
      aqi: 210,
      timestampMs: nowMs - 8 * 60_000,
    },
    {
      id: 'st-b',
      name: 'Distant Old Monitor',
      location: offsetPoint(pinB.location.lat, pinB.location.lng, 8.2, 200),
      aqi: 130,
      timestampMs: nowMs - 4 * 3_600_000,
    },
  ];

  const evalA = evaluateLocation(pinA, stations, nowMs, { nowHourOverride: 10 });
  const histA = new Array<number>(24).fill(180);
  histA[12] = 150;
  histA[13] = 146;
  histA[14] = 140;
  histA[15] = 144;

  // 12:00 PM - 2:00 PM (2 hours: 12, 13)
  const slot12to14 = evaluateCustomTimeSlot(evalA, 12, 14, nowMs, undefined, histA, {
    nowHourOverride: 10,
  });
  assert.equal(slot12to14.windowLabel, '12:00 PM – 2:00 PM');
  assert.equal(slot12to14.durationHours, 2);
  assert.equal(slot12to14.hourlyBreakdown.length, 2);
  assert.equal(slot12to14.historicalAverageAqi, 148);
  assert.ok(slot12to14.projectedAverageAqi < evalA.estimatedAqi); // afternoon boundary-layer dispersion improves over 10 AM

  // 12:00 PM - 4:00 PM (4 hours: 12, 13, 14, 15)
  const slot12to16 = evaluateCustomTimeSlot(evalA, 12, 16, nowMs, undefined, histA, {
    nowHourOverride: 10,
  });
  assert.equal(slot12to16.windowLabel, '12:00 PM – 4:00 PM');
  assert.equal(slot12to16.durationHours, 4);
  assert.equal(slot12to16.hourlyBreakdown.length, 4);
  assert.equal(slot12to16.historicalAverageAqi, 145);
  assert.ok(slot12to16.slotSigmaAqi > slot12to14.slotSigmaAqi); // longer 4h span widens forecast horizon uncertainty slightly

  // Ranking across [12:00 PM, 2:00 PM) keeps Verified Pin A above Unverified stale Pin B
  const ranked12to14 = rankLocationsForTimeSlot(
    [pinB, pinA],
    stations,
    12,
    14,
    nowMs,
    undefined,
    { 'pin-a': histA, 'pin-b': histA },
    { nowHourOverride: 10 }
  );
  assert.equal(ranked12to14[0].evaluation.target.id, 'pin-a');
  assert.equal(ranked12to14[0].evaluation.tier, 'VERIFIED');
  assert.equal(ranked12to14[1].evaluation.tier, 'UNVERIFIED');
});
