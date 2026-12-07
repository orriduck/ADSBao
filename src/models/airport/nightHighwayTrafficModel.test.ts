import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NIGHT_AERIAL_LAYER_IDS,
  NIGHT_MOTORWAY_GLOW_LAYER_ID,
  NIGHT_TRAFFIC_GLINT_SPECS,
  computeNightTrafficLayerOpacity,
  injectNightAerialLightLayers,
} from "@/models/airport/nightHighwayTrafficModel";

test("injects night motorway glow and traffic glint layers only in dark theme", () => {
  const baseStyle = {
    version: 8,
    sources: { openmaptiles: { type: "vector" } },
    layers: [
      { id: "background", type: "background" },
      { id: "road_motorway", type: "line", source: "openmaptiles", "source-layer": "transportation" },
      { id: "place_city", type: "symbol", source: "openmaptiles", "source-layer": "place" },
    ],
  };

  const light = injectNightAerialLightLayers(baseStyle, { theme: "light" });
  assert.equal(light.layers.length, baseStyle.layers.length);

  const dark = injectNightAerialLightLayers(baseStyle, { theme: "dark" });
  const ids = dark.layers.map((l) => String(l.id));
  for (const expectedId of NIGHT_AERIAL_LAYER_IDS) {
    assert.ok(ids.includes(expectedId), `expected ${expectedId} in dark style`);
  }

  // Glow sits below motorway core; traffic glints sit above motorway core and below labels
  const glowIdx = ids.indexOf(NIGHT_MOTORWAY_GLOW_LAYER_ID);
  const motorwayIdx = ids.indexOf("road_motorway");
  const headIdx = ids.indexOf(NIGHT_TRAFFIC_GLINT_SPECS[0].id);
  const labelIdx = ids.indexOf("place_city");
  assert.ok(glowIdx < motorwayIdx, "glow should render beneath motorway line");
  assert.ok(headIdx > motorwayIdx && headIdx < labelIdx, "traffic glints should sit between road and labels");
});

test("computeNightTrafficLayerOpacity stays within configured bounds and varies smoothly", () => {
  const spec = NIGHT_TRAFFIC_GLINT_SPECS[0];
  const samples = [0, 0.8, 1.9, 3.1, 4.7].map((t) => computeNightTrafficLayerOpacity(spec, t));
  for (const val of samples) {
    assert.ok(val >= spec.minOpacity && val <= spec.maxOpacity, `out of bounds: ${val}`);
  }
  assert.ok(new Set(samples).size >= 4, "opacity should shimmer across time");
});
