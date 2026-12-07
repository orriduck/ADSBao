import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ActiveRunwayTracker,
  resolveActiveRunways,
  runwayEndKey,
} from "./activeRunwayModel";

// Simplified KBOS-like runway pair (04R/22L and 15R/33L)
const SAMPLE_RUNWAY_MAP = {
  airport: "KBOS",
  runways: [
    {
      id: "04R-22L",
      ends: [
        { ident: "04R", lat: 42.353, lon: -71.007 },
        { ident: "22L", lat: 42.375, lon: -70.992 },
      ],
    },
    {
      id: "15R-33L",
      ends: [
        { ident: "15R", lat: 42.374, lon: -71.022 },
        { ident: "33L", lat: 42.352, lon: -70.999 },
      ],
    },
  ],
};

test("infers active arrival runway from two aligned descending aircraft on glideslope", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "A11111",
        lat: 42.279,
        lon: -71.057,
        track: 26,
        altitude: 1650,
        baroRate: -800,
        onGround: false,
      },
      {
        icao24: "A22222",
        lat: 42.22,
        lon: -71.097,
        track: 26,
        altitude: 3100,
        baroRate: -900,
        onGround: false,
      },
    ],
    metar: { rawWdir: 330, rawWspd: 10, rawWvrb: false },
  });

  assert.equal(result.source, "traffic");
  const key04R = runwayEndKey("04R-22L", "04R");
  const key33L = runwayEndKey("15R-33L", "33L");
  assert.equal(result.activeEndKeys.has(key04R), true);
  assert.equal(result.endsByKey[key04R].role, "arrival");
  assert.equal(result.activeEndKeys.has(key33L), false);
});

test("does not fabricate wind-guessed active runways before traffic confirms", () => {
  const tracker = new ActiveRunwayTracker();
  const t0 = 1_000_000;
  // Single aircraft 9 NM out: weak evidence, must stay "none" instead of guessing from wind
  const r1 = tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "A11111",
        lat: 42.22,
        lon: -71.097,
        track: 26,
        altitude: 3000,
        baroRate: -800,
        onGround: false,
      },
    ],
    metar: { rawWdir: 160, rawWspd: 7, rawWvrb: false },
    nowMs: t0,
  });
  assert.equal(r1.source, "none");
  assert.equal(r1.activeEndKeys.size, 0);

  // Two minutes later a second aircraft descends along the same 04R glideslope -> consensus!
  const r2 = tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "A22222",
        lat: 42.279,
        lon: -71.057,
        track: 26,
        altitude: 1650,
        baroRate: -800,
        onGround: false,
      },
    ],
    metar: { rawWdir: 160, rawWspd: 7, rawWvrb: false },
    nowMs: t0 + 120_000,
  });
  assert.equal(r2.source, "traffic");
  assert.equal(r2.activeEndKeys.has(runwayEndKey("04R-22L", "04R")), true);
});

test("uses geomRate and delta-altitude fallback when baroRate is null", () => {
  // Reproduces live adsb.fi transponders (e.g. BAW239 on 22L final) that omit baro_rate
  const geomResult = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "BAW239",
        lat: 42.456,
        lon: -70.937,
        track: 206,
        altitude: 1800,
        baroRate: null,
        geomRate: -960,
        onGround: false,
      },
    ],
    metar: { rawWdir: 160, rawWspd: 7, rawWvrb: false },
  });
  const key22L = runwayEndKey("04R-22L", "22L");
  assert.equal(geomResult.source, "traffic");
  assert.equal(geomResult.activeEndKeys.has(key22L), true);
  assert.equal(geomResult.endsByKey[key22L].role, "arrival");

  // When both baroRate and geomRate are absent, infer descent from consecutive altitude frames
  const tracker = new ActiveRunwayTracker();
  const t0 = 5_000_000;
  tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "NVR001",
        lat: 42.468,
        lon: -70.929,
        track: 206,
        altitude: 2000,
        baroRate: null,
        geomRate: null,
        onGround: false,
      },
    ],
    nowMs: t0,
  });
  const deltaResult = tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "NVR001",
        lat: 42.456,
        lon: -70.937,
        track: 206,
        altitude: 1800,
        baroRate: null,
        geomRate: null,
        onGround: false,
      },
    ],
    nowMs: t0 + 15_000,
  });
  assert.equal(deltaResult.source, "traffic");
  assert.equal(deltaResult.activeEndKeys.has(key22L), true);
});

test("confirms departure runway from ground-to-air liftoff and retains memory during lulls", () => {
  const tracker = new ActiveRunwayTracker();
  const t0 = 2_000_000;
  // Frame 1: aircraft rolling on ground
  tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "DEP001",
        lat: 42.364,
        lon: -70.999,
        track: 206,
        altitude: 20,
        baroRate: 0,
        onGround: true,
      },
    ],
    metar: { rawWdir: 220, rawWspd: 12, rawWvrb: false },
    nowMs: t0,
  });

  // Frame 2: aircraft lifts off past 04R end heading 206° (departing 22L)
  const r2 = tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "DEP001",
        lat: 42.338,
        lon: -71.017,
        track: 206,
        altitude: 700,
        baroRate: 1800,
        onGround: false,
      },
    ],
    metar: { rawWdir: 220, rawWspd: 12, rawWvrb: false },
    nowMs: t0 + 25_000,
  });
  const key22L = runwayEndKey("04R-22L", "22L");
  assert.equal(r2.source, "traffic");
  assert.equal(r2.activeEndKeys.has(key22L), true);
  assert.equal(r2.endsByKey[key22L].role, "departure");

  // Frame 3: 3 minutes later, airspace is quiet -> sliding window retains 22L without flickering
  const r3 = tracker.update({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [],
    metar: { rawWdir: 220, rawWspd: 12, rawWvrb: false },
    nowMs: t0 + 205_000,
  });
  assert.equal(r3.activeEndKeys.has(key22L), true);
});

test("uses AGL altitude for high-elevation airports like KDEN (5434 ft)", () => {
  const denRunwayMap = {
    airport: "KDEN",
    runways: [
      {
        id: "16R-34L",
        ends: [
          { ident: "16R", lat: 39.895, lon: -104.673 },
          { ident: "34L", lat: 39.85, lon: -104.673 },
        ],
      },
    ],
  };
  const result = resolveActiveRunways({
    runwayMap: denRunwayMap,
    airportElevationFt: 5434,
    aircraft: [
      {
        icao24: "DEN001",
        // 1.0 NM past 34L end (heading 180°, departing 16R) at 6050 ft MSL (= 616 ft AGL!)
        lat: 39.833,
        lon: -104.673,
        track: 180,
        altitude: 6050,
        baroRate: 1600,
        onGround: false,
      },
    ],
    metar: { rawWdir: 180, rawWspd: 10, rawWvrb: false },
  });

  assert.equal(result.source, "traffic");
  assert.equal(result.activeEndKeys.has(runwayEndKey("16R-34L", "16R")), true);
});

test("does not falsely mark a crosswind runway as active departure when a jet turns after takeoff", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        icao24: "TURN01",
        lat: 42.33,
        lon: -70.99,
        track: 138,
        altitude: 3200,
        baroRate: 1800,
        onGround: false,
      },
    ],
    metar: { rawWdir: 220, rawWspd: 12, rawWvrb: false },
  });

  const key15R = runwayEndKey("15R-33L", "15R");
  assert.equal(result.activeEndKeys.has(key15R), false);
});
