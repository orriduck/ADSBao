import assert from "node:assert/strict";
import { test } from "vitest";
import { runwayEndKey, type ActiveRunwayAnalysis } from "./activeRunwayModel";
import { analyzeRunwayWind } from "./runwayWindModel";

// North-south runway 36/18: 36 faces 000° true, 18 faces 180° true
const RUNWAY_MAP = {
  airport: "KTEST",
  runways: [
    {
      id: "18/36",
      ends: [
        { ident: "36", lat: 40.0, lon: -75.0 },
        { ident: "18", lat: 40.02, lon: -75.0 },
      ],
    },
    {
      id: "09/27",
      ends: [
        { ident: "09", lat: 40.01, lon: -75.02 },
        { ident: "27", lat: 40.01, lon: -74.99 },
      ],
    },
  ],
};

test("decomposes steady wind and gusts into headwind and left/right crosswind", () => {
  const activeRunways: ActiveRunwayAnalysis = {
    endsByKey: {
      [runwayEndKey("18/36", "36")]: {
        runwayId: "18/36",
        ident: "36",
        active: true,
        role: "arrival",
        arrivalCount: 3,
        departureCount: 0,
        headwindKt: 17,
        inboundHeadingDeg: 0,
      },
    },
    activeRunwayIds: new Set(["18/36"]),
    activeEndKeys: new Set([runwayEndKey("18/36", "36")]),
    signature: "18/36:36:arrival",
    source: "traffic",
  };

  // Wind from 030° at 20 kt gusting 30 kt -> for RWY 36 (000° true):
  // headwind = 20 * cos(30°) = 17 kt, crosswind = 20 * sin(30°) = 10 kt from Right
  const rightCross = analyzeRunwayWind({
    runwayMap: RUNWAY_MAP,
    activeRunways,
    metar: { rawWdir: 30, rawWspd: 20, rawWgst: 30, rawWvrb: false },
  });

  assert.equal(rightCross.status, "steady");
  assert.equal(rightCross.basis, "active");
  assert.equal(rightCross.entries.length, 1);
  assert.equal(rightCross.entries[0].ident, "36");
  assert.equal(rightCross.entries[0].active, true);
  assert.equal(rightCross.entries[0].headwindKt, 17);
  assert.equal(rightCross.entries[0].crosswindKt, 10);
  assert.equal(rightCross.entries[0].crosswindSide, "R");
  assert.equal(rightCross.entries[0].gustHeadwindKt, 26);
  assert.equal(rightCross.entries[0].gustCrosswindKt, 15);

  // Wind from 330° at 20 kt -> 10 kt crosswind from Left
  const leftCross = analyzeRunwayWind({
    runwayMap: RUNWAY_MAP,
    activeRunways,
    metar: { rawWdir: 330, rawWspd: 20, rawWgst: null, rawWvrb: false },
  });
  assert.equal(leftCross.status, "steady");
  assert.equal(leftCross.entries[0].crosswindSide, "L");
  assert.equal(leftCross.entries[0].crosswindKt, 10);
  assert.equal(leftCross.entries[0].gustCrosswindKt, null);
});

test("reports calm and variable winds honestly without fabricating components", () => {
  const calm = analyzeRunwayWind({
    runwayMap: RUNWAY_MAP,
    metar: { rawWdir: 0, rawWspd: 0, rawWgst: null, rawWvrb: false },
  });
  assert.equal(calm.status, "calm");
  assert.equal(calm.entries.length, 0);

  const variable = analyzeRunwayWind({
    runwayMap: RUNWAY_MAP,
    metar: { rawWdir: null, rawWspd: 5, rawWgst: null, rawWvrb: true },
  });
  assert.equal(variable.status, "variable");
  assert.equal(variable.windSpeedKt, 5);
  assert.equal(variable.entries.length, 0);
});

test("falls back to wind-favored end per physical runway without claiming active when traffic is absent", () => {
  // Wind from 290° favors 36 over 18 and 27 over 09
  const summary = analyzeRunwayWind({
    runwayMap: RUNWAY_MAP,
    activeRunways: null,
    metar: { rawWdir: 290, rawWspd: 15, rawWgst: null, rawWvrb: false },
  });

  assert.equal(summary.status, "steady");
  assert.equal(summary.basis, "favored");
  assert.equal(summary.entries.length, 2);
  assert.deepEqual(
    summary.entries.map((entry) => entry.ident),
    ["27", "36"],
  );
  assert.equal(summary.entries.every((entry) => entry.active === false), true);
});
