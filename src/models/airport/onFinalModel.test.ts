import assert from "node:assert/strict";
import { test } from "vitest";
import { runwayEndKey, type ActiveRunwayAnalysis } from "./activeRunwayModel";
import { OnFinalTracker } from "./onFinalModel";

// Two closely spaced parallel east-west runways (28L & 28R, heading 270° true, separated by ~0.18 NM)
// Thresholds sit on the east side (-122.36); approach ray extends east (090° true).
const PARALLEL_RUNWAY_MAP = {
  airport: "KSFO",
  runways: [
    {
      id: "10R/28L",
      ends: [
        { ident: "28L", lat: 37.610, lon: -122.360 },
        { ident: "10R", lat: 37.610, lon: -122.390 },
      ],
    },
    {
      id: "10L/28R",
      ends: [
        { ident: "28R", lat: 37.613, lon: -122.360 },
        { ident: "10L", lat: 37.613, lon: -122.390 },
      ],
    },
  ],
};

function makeActiveParallelAnalysis(): ActiveRunwayAnalysis {
  const kL = runwayEndKey("10R/28L", "28L");
  const kR = runwayEndKey("10L/28R", "28R");
  return {
    endsByKey: {
      [kL]: {
        runwayId: "10R/28L",
        ident: "28L",
        active: true,
        role: "arrival",
        arrivalCount: 4,
        departureCount: 0,
        headwindKt: 12,
        inboundHeadingDeg: 270,
      },
      [kR]: {
        runwayId: "10L/28R",
        ident: "28R",
        active: true,
        role: "arrival",
        arrivalCount: 3,
        departureCount: 0,
        headwindKt: 12,
        inboundHeadingDeg: 270,
      },
    },
    activeRunwayIds: new Set(["10R/28L", "10L/28R"]),
    activeEndKeys: new Set([kL, kR]),
    signature: "parallel",
    source: "traffic",
  };
}

// Helper: place an aircraft `distNm` east of threshold (37.610, -122.360) on approach to 28L
function pointEastOf(lat: number, lon: number, distNm: number) {
  const lonOffset = distNm / (60 * Math.cos((lat * Math.PI) / 180));
  return { lat, lon: lon + lonOffset };
}

test("requires traffic-confirmed active runways and 2 consecutive frames before emitting On Final", () => {
  const tracker = new OnFinalTracker();
  const activeRunways = makeActiveParallelAnalysis();
  const pos = pointEastOf(37.610, -122.360, 4.0);
  const aircraft = [
    {
      icao24: "A11111",
      callsign: "UAL412",
      type: "B77W",
      lat: pos.lat,
      lon: pos.lon,
      track: 270,
      altitude: 1300, // ~1287 ft AGL (expected ~1272 ft at 4 NM)
      baroRate: -700,
      velocity: 158,
    },
  ];

  // Never emits when activeRunways is not traffic-confirmed
  assert.deepEqual(
    tracker.update({
      airportIcao: "KSFO",
      airportIata: "SFO",
      runwayMap: PARALLEL_RUNWAY_MAP,
      activeRunways: { ...activeRunways, source: "wind" },
      aircraft,
      airportElevationFt: 13,
      nowMs: 1_000,
    }),
    [],
  );

  // Frame 1: observed, not yet emitted (prevents single-frame crossings)
  const frame1 = tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft,
    airportElevationFt: 13,
    nowMs: 10_000,
  });
  assert.equal(frame1.length, 0);

  // Frame 2: confirmed -> emitted with merged parallel corridor "28L/R" beyond 2 NM
  const frame2 = tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft,
    airportElevationFt: 13,
    nowMs: 13_000,
  });
  assert.equal(frame2.length, 1);
  assert.equal(frame2[0].callsign, "UAL412");
  assert.equal(frame2[0].runwayLabel, "28L/R");
  assert.equal(frame2[0].distanceNm, 4.0);
  assert.equal(frame2[0].groundSpeedKt, 158);
});

test("resolves exact parallel runway inside 2 NM on centerline and sorts closest-first", () => {
  const tracker = new OnFinalTracker();
  const activeRunways = makeActiveParallelAnalysis();
  const nearPos = pointEastOf(37.610, -122.360, 1.4);
  const farPos = pointEastOf(37.613, -122.360, 4.8);
  const aircraft = [
    {
      icao24: "FAR001",
      callsign: "DAL200",
      type: "A359",
      lat: farPos.lat,
      lon: farPos.lon,
      track: 271,
      altitude: 1550,
      baroRate: -750,
      velocity: 162,
    },
    {
      icao24: "NEAR01",
      callsign: "SWA100",
      type: "B738",
      lat: nearPos.lat,
      lon: nearPos.lon,
      track: 270,
      altitude: 460,
      baroRate: -650,
      velocity: 138,
    },
  ];

  tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft,
    airportElevationFt: 13,
    nowMs: 10_000,
  });
  const confirmed = tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft,
    airportElevationFt: 13,
    nowMs: 13_000,
  });

  assert.equal(confirmed.length, 2);
  assert.equal(confirmed[0].callsign, "SWA100");
  assert.equal(confirmed[0].runwayLabel, "28L");
  assert.equal(confirmed[1].callsign, "DAL200");
  assert.equal(confirmed[1].runwayLabel, "28L/R");
});

test("immediately evicts go-around climbs and rejects aircraft bound for a different airport", () => {
  const tracker = new OnFinalTracker();
  const activeRunways = makeActiveParallelAnalysis();
  const pos = pointEastOf(37.610, -122.360, 2.5);

  const neighborFlight = {
    icao24: "OAK999",
    callsign: "SWA999",
    lat: pos.lat,
    lon: pos.lon,
    track: 270,
    altitude: 820,
    baroRate: -650,
    velocity: 145,
    flightRoute: { destination: { icao: "KOAK", iata: "OAK" } },
  };
  const validFlight = {
    icao24: "SFO123",
    callsign: "UAL123",
    lat: pos.lat,
    lon: pos.lon,
    track: 270,
    altitude: 820,
    baroRate: -650,
    velocity: 145,
    flightRoute: { destination: { icao: "KSFO", iata: "SFO" } },
  };

  tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft: [neighborFlight, validFlight],
    airportElevationFt: 13,
    nowMs: 10_000,
  });
  const frame2 = tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft: [neighborFlight, validFlight],
    airportElevationFt: 13,
    nowMs: 13_000,
  });
  assert.deepEqual(
    frame2.map((entry) => entry.callsign),
    ["UAL123"],
  );

  // Pilot initiates go-around (+900 fpm) -> immediately evicted
  const goAroundFrame = tracker.update({
    airportIcao: "KSFO",
    airportIata: "SFO",
    runwayMap: PARALLEL_RUNWAY_MAP,
    activeRunways,
    aircraft: [{ ...validFlight, baroRate: 900 }],
    airportElevationFt: 13,
    nowMs: 16_000,
  });
  assert.equal(goAroundFrame.length, 0);
});
