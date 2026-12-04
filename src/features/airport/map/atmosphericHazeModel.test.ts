import assert from "node:assert/strict";
import { AIRPORT_MAP_ZOOM_MIN } from "../../../config/aviation";
import {
  ATMOSPHERIC_HAZE_LAYER_ID,
  ATMOSPHERIC_HAZE_PALETTES,
  ATMOSPHERIC_HAZE_ZOOM,
  buildAtmosphericHazeLayer,
  buildAtmosphericHazeOpacityExpression,
  resolveAtmosphericHazePalette,
  resolveAtmosphericHazeStrength,
  withAtmosphericHazeLayer,
} from "./atmosphericHazeModel";

assert.equal(ATMOSPHERIC_HAZE_ZOOM.full, AIRPORT_MAP_ZOOM_MIN);
assert.equal(resolveAtmosphericHazeStrength(AIRPORT_MAP_ZOOM_MIN), 1);
assert.equal(resolveAtmosphericHazeStrength(4), 1, "continent views stay at full haze");
assert.equal(resolveAtmosphericHazeStrength(ATMOSPHERIC_HAZE_ZOOM.clear), 0);
assert.equal(resolveAtmosphericHazeStrength(15), 0);
assert.equal(resolveAtmosphericHazeStrength(Number.NaN), 0);

const midpoint = (ATMOSPHERIC_HAZE_ZOOM.full + ATMOSPHERIC_HAZE_ZOOM.clear) / 2;
assert.ok(Math.abs(resolveAtmosphericHazeStrength(midpoint) - 0.5) < 1e-9);

let previous = Infinity;
for (let zoom = 8; zoom <= 15; zoom += 0.125) {
  const strength = resolveAtmosphericHazeStrength(zoom);
  assert.ok(strength <= previous + 1e-12, `haze never thickens as zoom rises (${zoom})`);
  assert.ok(strength >= 0 && strength <= 1);
  previous = strength;
}

const easeIn = resolveAtmosphericHazeStrength(ATMOSPHERIC_HAZE_ZOOM.full + 0.25);
const easeOut = resolveAtmosphericHazeStrength(ATMOSPHERIC_HAZE_ZOOM.clear - 0.25);
assert.ok(1 - easeIn < 0.02, "curve leaves full haze gently");
assert.ok(easeOut < 0.02, "curve reaches clear air gently");

assert.equal(resolveAtmosphericHazePalette("light"), ATMOSPHERIC_HAZE_PALETTES.light);
assert.equal(resolveAtmosphericHazePalette("dark"), ATMOSPHERIC_HAZE_PALETTES.dark);
assert.equal(resolveAtmosphericHazePalette(undefined), ATMOSPHERIC_HAZE_PALETTES.dark);
for (const { color, maxOpacity } of Object.values(ATMOSPHERIC_HAZE_PALETTES)) {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(color.slice(i, i + 2), 16));
  assert.ok(b > g && g > r, `${color} reads as blue`);
  assert.ok(maxOpacity > 0 && maxOpacity <= 0.45, "the veil stays light");
}

const expression = buildAtmosphericHazeOpacityExpression("light");
assert.deepEqual(expression.slice(0, 3), ["interpolate", ["linear"], ["zoom"]]);
const stops = expression.slice(3) as number[];
assert.equal(stops[0], AIRPORT_MAP_ZOOM_MIN - 1, "stops use MapLibre zoom (Leaflet - 1)");
assert.equal(stops[1], ATMOSPHERIC_HAZE_PALETTES.light.maxOpacity);
assert.equal(stops.at(-2), ATMOSPHERIC_HAZE_ZOOM.clear - 1);
assert.equal(stops.at(-1), 0);
for (let i = 2; i < stops.length; i += 2) {
  assert.ok(stops[i] > stops[i - 2], "stop zooms ascend");
  const expected =
    ATMOSPHERIC_HAZE_PALETTES.light.maxOpacity *
    resolveAtmosphericHazeStrength(stops[i] + 1);
  assert.ok(Math.abs(stops[i + 1] - expected) < 0.001);
}

const layer = buildAtmosphericHazeLayer({ theme: "dark", enabled: false });
assert.equal(layer.id, ATMOSPHERIC_HAZE_LAYER_ID);
assert.equal(layer.type, "background");
assert.equal(layer.layout.visibility, "none");
assert.equal(layer.paint["background-color"], ATMOSPHERIC_HAZE_PALETTES.dark.color);
assert.equal(buildAtmosphericHazeLayer({ theme: "light" }).layout.visibility, "visible");

const baseStyle = {
  version: 8,
  layers: [
    { id: "background", type: "background" },
    { id: "water", type: "fill" },
    { id: "roads", type: "line" },
    { id: "place_city", type: "symbol" },
    { id: "place_town", type: "symbol" },
  ],
};
const hazed = withAtmosphericHazeLayer(baseStyle, { theme: "light" });
assert.deepEqual(
  hazed.layers.map((item) => item.id),
  ["background", "water", "roads", ATMOSPHERIC_HAZE_LAYER_ID, "place_city", "place_town"],
  "haze covers geography but leaves base-map labels crisp",
);
assert.equal(baseStyle.layers.length, 5, "input style is not mutated");
assert.equal(
  withAtmosphericHazeLayer(hazed, { theme: "dark" }).layers.filter(
    (item) => item.id === ATMOSPHERIC_HAZE_LAYER_ID,
  ).length,
  1,
  "re-applying replaces the existing haze layer",
);
assert.equal(
  withAtmosphericHazeLayer({ layers: [{ id: "bg", type: "background" }] }, { theme: "light" })
    .layers.at(-1).id,
  ATMOSPHERIC_HAZE_LAYER_ID,
);
