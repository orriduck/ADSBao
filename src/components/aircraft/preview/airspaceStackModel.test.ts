import assert from "node:assert/strict";

import {
  buildAirspaceStack,
  formatStackLimitLabel,
  resolveAirspaceLimitFeet,
} from "./airspaceStackModel";

{
  // OpenAIP units: 0 metres, 1 feet, 6 flight level.
  assert.equal(resolveAirspaceLimitFeet({ value: 0, unit: 1, referenceDatum: 0 }), 0);
  assert.equal(resolveAirspaceLimitFeet({ value: 2500, unit: 1, referenceDatum: 1 }), 2500);
  assert.equal(resolveAirspaceLimitFeet({ value: 195, unit: 6, referenceDatum: 2 }), 19500);
  assert.equal(resolveAirspaceLimitFeet({ value: 300, unit: 0, referenceDatum: 1 }), 984);
  assert.equal(resolveAirspaceLimitFeet(null, "SFC"), 0);
  assert.equal(resolveAirspaceLimitFeet(null, "FL 100"), 10000);
  assert.equal(resolveAirspaceLimitFeet(null, "4,500 ft MSL"), 4500);
  assert.equal(resolveAirspaceLimitFeet(null, "UNL"), null);
}

{
  assert.equal(formatStackLimitLabel("SFC"), "SFC");
  assert.equal(formatStackLimitLabel("GND", true), "地表");
  assert.equal(formatStackLimitLabel("2500 ft MSL"), "2500 ft");
  assert.equal(formatStackLimitLabel("700 ft AGL"), "700 AGL");
  assert.equal(formatStackLimitLabel("FL 195"), "FL195");
}

const limit = (value: number, unit = 1) => ({ value, unit, referenceDatum: 1 });

{
  // Bottom to top by floor; touching ranges share one lane.
  const stack = buildAirspaceStack(
    [
      { id: "tma-high", name: "TMA high", type: "7", icaoClass: 2, lowerLimit: limit(3500), upperLimit: limit(100, 6), lowerLimitLabel: "3500 ft MSL", upperLimitLabel: "FL 100" },
      { id: "ctr", name: "CTR", type: "4", icaoClass: 3, lowerLimit: limit(0), upperLimit: limit(2500), lowerLimitLabel: "SFC", upperLimitLabel: "2500 ft MSL" },
      { id: "tma-low", name: "TMA low", type: "7", icaoClass: 2, lowerLimit: limit(2500), upperLimit: limit(3500), lowerLimitLabel: "2500 ft MSL", upperLimitLabel: "3500 ft MSL" },
    ],
    "tma-low",
  );
  assert.deepEqual(stack.segments.map((segment) => segment.id), ["ctr", "tma-low", "tma-high"]);
  assert.equal(stack.laneCount, 1);
  assert.deepEqual(stack.segments.map((segment) => segment.active), [false, true, false]);
  assert.deepEqual(stack.segments.map((segment) => segment.category), ["class-d", "class-c", "class-c"]);
  assert.equal(stack.segments[0].bottomPct, 0);
  assert.equal(stack.segments[2].bottomPct + stack.segments[2].heightPct, 100);
  // Square-root scale: 2500 ft of 10000 ft fills half the bar.
  assert.equal(stack.segments[0].heightPct, 50);
  assert.equal(stack.labels?.ceiling.label, "3500 ft");
  assert.equal(stack.labels?.floor.label, "2500 ft");
  assert.ok((stack.labels?.ceiling.pct ?? 0) - (stack.labels?.floor.pct ?? 0) >= 16);
}

{
  // Overlapping ranges go side by side; the first is active by default.
  const stack = buildAirspaceStack([
    { id: "b", lowerLimit: limit(0), upperLimit: limit(7000) },
    { id: "r", type: "1", lowerLimit: limit(0), upperLimit: limit(2000) },
  ]);
  assert.deepEqual(stack.segments.map((segment) => [segment.id, segment.lane]), [["r", 0], ["b", 1]]);
  assert.equal(stack.laneCount, 2);
  assert.equal(stack.segments[0].active, true);
}

{
  // One airspace: a single segment from its floor to its ceiling.
  const stack = buildAirspaceStack([
    { id: "b", lowerLimitLabel: "1500 ft MSL", upperLimitLabel: "7000 ft MSL" },
  ], "b");
  assert.equal(stack.segments.length, 1);
  assert.equal(stack.segments[0].bottomPct > 0, true);
  assert.equal(stack.segments[0].bottomPct + stack.segments[0].heightPct, 100);
  assert.equal(stack.labels?.floor.label, "1500 ft");
  assert.equal(stack.labels?.ceiling.label, "7000 ft");

  // Unknown ceilings reach the top of the bar.
  const open = buildAirspaceStack([
    { id: "low", lowerLimitLabel: "SFC", upperLimitLabel: "2000 ft MSL" },
    { id: "unl", lowerLimitLabel: "2000 ft MSL", upperLimitLabel: "UNL" },
  ]);
  assert.equal(open.segments[1].bottomPct + open.segments[1].heightPct, 100);

  assert.deepEqual(buildAirspaceStack([]).segments, []);
  assert.equal(buildAirspaceStack([]).labels, null);
}

console.log("airspaceStackModel.test.ts ok");
