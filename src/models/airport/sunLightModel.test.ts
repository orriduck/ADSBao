import assert from "node:assert/strict";
import { test } from "vitest";

import { resolveSunPosition } from "@/models/airport/sunPositionModel";
import {
  SUN_LIGHT_LAYER_ID,
  SUN_LIGHT_TINTS,
  buildSunLightLayer,
  resolveBlueHourWeight,
  resolveGoldenHourWeight,
  resolveSunAreaKey,
  resolveSunLight,
  resolveSunLightTint,
  resolveSunTimeOverride,
  resolveTerrainAtmosphericShading,
} from "@/models/airport/sunLightModel";

const near = (actual: number, expected: number, tolerance: number, label: string) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: ${actual.toFixed(2)} vs ${expected}`,
  );

// Reference values from the NOAA solar calculator's algorithm (geometric,
// without refraction).
test("sun position matches NOAA within half a degree", () => {
  const cases = [
    // LAX, 2026-12-05 12:00 PST: low winter sun just past solar noon.
    { at: "2026-12-05T20:00:00Z", lat: 33.9416, lon: -118.4085, az: 184.33, el: 33.49 },
    // London Heathrow, summer solstice noon UTC.
    { at: "2026-06-21T12:00:00Z", lat: 51.4775, lon: -0.4614, az: 178.21, el: 61.95 },
    // LAX at sunrise.
    { at: "2026-12-05T14:46:00Z", lat: 33.9416, lon: -118.4085, az: 116.98, el: -0.51 },
    // Sydney, local evening: sun low in the west-southwest.
    { at: "2026-12-05T08:00:00Z", lat: -33.9461, lon: 151.1772, az: 249.35, el: 9.51 },
  ];
  for (const c of cases) {
    const sun = resolveSunPosition(new Date(c.at), c.lat, c.lon);
    near(sun.azimuthDeg, c.az, 0.5, `${c.at} azimuth`);
    near(sun.elevationDeg, c.el, 0.5, `${c.at} elevation`);
  }
});

test("azimuth stays in [0, 360) and elevation within the sky", () => {
  for (let h = 0; h < 48; h += 1) {
    const sun = resolveSunPosition(new Date(Date.UTC(2026, 2, 20, h / 2)), 40, -74);
    assert.ok(sun.azimuthDeg >= 0 && sun.azimuthDeg < 360);
    assert.ok(sun.elevationDeg >= -90 && sun.elevationDeg <= 90);
  }
});

test("sun light needs a real position and rounds to a tenth", () => {
  assert.equal(resolveSunLight(new Date(), Number.NaN, 0), null);
  const sun = resolveSunLight(new Date("2026-12-05T20:00:00Z"), 33.94, -118.41)!;
  assert.equal(sun.elevationDeg, Math.round(sun.elevationDeg * 10) / 10);
});

test("map light: neutral by day, warm in golden hour, blue in blue hour, none at night", () => {
  assert.equal(resolveSunLightTint(45, "light").opacity, 0, "midday is neutral");
  assert.equal(resolveSunLightTint(-15, "light").opacity, 0, "night keeps its own style");
  assert.equal(resolveSunLightTint(null, "light").opacity, 0);

  const golden = resolveSunLightTint(3, "light");
  const [gr, , gb] = golden.color.match(/\d+/g)!.map(Number);
  assert.ok(gr > gb, "golden hour is warm");
  assert.ok(golden.opacity > 0.04 && golden.opacity <= SUN_LIGHT_TINTS.golden.maxOpacity);

  const blue = resolveSunLightTint(-6, "light");
  const [br, , bb] = blue.color.match(/\d+/g)!.map(Number);
  assert.ok(bb > br, "blue hour is cool");
  assert.ok(blue.opacity > 0.05 && blue.opacity <= SUN_LIGHT_TINTS.blue.maxOpacity);

  assert.ok(resolveSunLightTint(3, "dark").opacity < golden.opacity, "night style tinted less");
  for (let e = -20; e <= 60; e += 0.5) {
    const { opacity } = resolveSunLightTint(e, "light");
    assert.ok(opacity >= 0 && opacity <= 0.1, `subtle at ${e}`);
  }
});

test("golden and blue hour weights cross fade around the horizon", () => {
  assert.equal(resolveGoldenHourWeight(3), 1);
  assert.equal(resolveGoldenHourWeight(20), 0);
  assert.equal(resolveBlueHourWeight(-6), 1);
  assert.equal(resolveBlueHourWeight(1), 0);
  assert.equal(resolveBlueHourWeight(-12), 0);
});

test("?sunTime previews a fixed instant", () => {
  assert.equal(
    resolveSunTimeOverride("?sunTime=2026-12-05T21:30Z")?.toISOString(),
    "2026-12-05T21:30:00.000Z",
  );
  assert.equal(resolveSunTimeOverride("?sunTime=nope"), null);
  assert.equal(resolveSunTimeOverride("?locale=en"), null);
  assert.equal(resolveSunTimeOverride(""), null);
});

test("the sun is recomputed only when the centre enters a new area", () => {
  assert.equal(resolveSunAreaKey(33.94, -118.41), resolveSunAreaKey(34.1, -118.2));
  assert.notEqual(resolveSunAreaKey(33.94, -118.41), resolveSunAreaKey(37.6, -122.4));
  assert.equal(resolveSunAreaKey(Number.NaN, 0), "");
});

test("sun light layer hides itself when there is nothing to tint", () => {
  const off = buildSunLightLayer({ color: "rgb(255, 255, 255)", opacity: 0 });
  assert.equal(off.id, SUN_LIGHT_LAYER_ID);
  assert.equal(off.type, "background");
  assert.equal(off.layout.visibility, "none");
  const on = buildSunLightLayer(resolveSunLightTint(3, "light"));
  assert.equal(on.layout.visibility, "visible");
});

test("terrain atmospheric shading tracks sun azimuth and deepens Rayleigh shadow at low sun", () => {
  assert.equal(resolveTerrainAtmosphericShading({ azimuthDeg: 240, elevationDeg: 10 }, "dark"), null);
  assert.equal(resolveTerrainAtmosphericShading(null, "light"), null);

  const noon = resolveTerrainAtmosphericShading({ azimuthDeg: 180, elevationDeg: 58 }, "light")!;
  const golden = resolveTerrainAtmosphericShading({ azimuthDeg: 255, elevationDeg: 7 }, "light")!;

  assert.equal(noon.direction, 180);
  assert.equal(golden.direction, 255);
  assert.ok(golden.exaggeration > noon.exaggeration, "low sun increases grazing relief");

  const [, , nb, na] = noon.shadowColor.match(/[\d.]+/g)!.map(Number);
  const [gr, , gb, ga] = golden.shadowColor.match(/[\d.]+/g)!.map(Number);
  assert.ok(ga > na, "low sun casts deeper localized slope shadow");
  assert.ok(gb > gr && gb > nb, "low sun shifts shadow toward Rayleigh cool blue");
});
