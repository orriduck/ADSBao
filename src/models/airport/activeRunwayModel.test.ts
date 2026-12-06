import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveActiveRunways, runwayEndKey } from "./activeRunwayModel";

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

test("infers active arrival runway from aligned descending aircraft", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        // ~5 NM southwest of 04R threshold, flying ~026° inbound toward 04R
        lat: 42.279,
        lon: -71.057,
        track: 26,
        altitude: 1800,
        baroRate: -800,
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

test("falls back to METAR headwind when no traffic is aligned", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [],
    metar: { rawWdir: 330, rawWspd: 14, rawWvrb: false },
  });

  assert.equal(result.source, "wind");
  const key33L = runwayEndKey("15R-33L", "33L");
  assert.equal(result.activeEndKeys.has(key33L), true);
  assert.equal(result.endsByKey[key33L].role, "wind");
  assert.equal(result.activeRunwayIds.has("15R-33L"), true);
  assert.equal(result.activeRunwayIds.has("04R-22L"), false);
});

test("ignores ground aircraft and high-altitude overflights", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        lat: 42.279,
        lon: -71.057,
        track: 26,
        altitude: 34000,
        baroRate: 0,
        onGround: false,
      },
      {
        lat: 42.36,
        lon: -71.003,
        track: 26,
        altitude: 0,
        baroRate: 0,
        onGround: true,
      },
    ],
    metar: { rawWdir: null, rawWspd: 0, rawWvrb: true },
  });

  assert.equal(result.source, "none");
  assert.equal(result.activeEndKeys.size, 0);
});

test("does not falsely mark a crosswind runway as active departure when a jet turns after takeoff", () => {
  const result = resolveActiveRunways({
    runwayMap: SAMPLE_RUNWAY_MAP,
    aircraft: [
      {
        // Jet that departed 22L and turned left onto ~135° over the harbor,
        // ~1.0 NM laterally offset from 15R's extended centerline at 3200 ft.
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

  // Should fall back to wind (22L), NOT falsely trigger 15R as a departure runway
  const key15R = runwayEndKey("15R-33L", "15R");
  assert.equal(result.activeEndKeys.has(key15R), false);
});
