import assert from "node:assert/strict";
import test from "node:test";

import {
  AIRCRAFT_SHADOW_BLUR_PX,
  AIRCRAFT_SPRITE_LIGHT_BUCKETS,
  BASE_LIGHT_AZIMUTH_DEG,
  facetNormalForHeading,
  resolveAircraftCastShadow,
  resolveAircraftModelLook,
  resolveSunShadowLengthFactor,
  resolveSunShadowStrength,
  resolveAircraftShadow,
  resolveSpriteLightBucket,
  shadeForNormal,
  shadeRgb,
  spriteHeadingForBucket,
} from "./aircraftModelLook";

const day = resolveAircraftModelLook(false);
const night = resolveAircraftModelLook(true);
const luminance = (rgb: readonly number[]) => (rgb[0] + rgb[1] + rgb[2]) / 3;

test("both maps use a grey model, never black", () => {
  for (const look of [day, night]) {
    for (const tone of ["air", "ground"] as const) {
      const darkest = shadeRgb(look, tone, look.floor);
      assert.ok(luminance(darkest) > 0.3, `${look.dark} ${tone} shaded side too dark`);
      assert.ok(luminance(look.albedo[tone]) > 0.45);
    }
  }
});

test("ground traffic reads greyer than airborne traffic", () => {
  for (const look of [day, night]) {
    assert.ok(luminance(look.albedo.ground) < luminance(look.albedo.air));
  }
});

test("the night model does not glow", () => {
  assert.ok(night.spec <= day.spec);
  assert.ok(luminance(night.albedo.air) <= 0.9);
});

test("with no sun the light comes from the upper-left of the screen", () => {
  for (const look of [day, night]) {
    const upperLeft = shadeForNormal(look, [-0.7, 0.7, 0.2]);
    const lowerRight = shadeForNormal(look, [0.7, -0.7, 0.2]);
    assert.ok(upperLeft > lowerRight);
    assert.ok(lowerRight >= look.floor);
  }
});

test("the lit facet of an arrow swaps sides as it turns", () => {
  const port = (h: number) => shadeForNormal(day, facetNormalForHeading(h, -0.6));
  const starboard = (h: number) => shadeForNormal(day, facetNormalForHeading(h, 0.6));
  // Heading north: the port (left) facet faces the upper-left light.
  assert.ok(port(0) > starboard(0));
  // Heading south: the starboard facet now faces left.
  assert.ok(starboard(180) > port(180));
});

test("with no sun the shadow keeps the old upper-left light", () => {
  assert.ok(Math.abs(BASE_LIGHT_AZIMUTH_DEG - 317.7) < 0.1);
  const s = resolveAircraftCastShadow(null, 10000, false);
  assert.ok(s.x > 0 && s.y > 0, "down-right");
  assert.ok(s.alpha > 0.5);
});

const sun = (azimuthDeg: number, elevationDeg: number) => ({ azimuthDeg, elevationDeg });
const length = (s: { x: number; y: number }) => Math.hypot(s.x, s.y);

test("cast shadows fall away from the sun", () => {
  const south = resolveAircraftCastShadow(sun(180, 30), 10000, false);
  assert.ok(Math.abs(south.x) < 1e-9 && south.y < 0, "sun in the south → shadow up (north)");
  const east = resolveAircraftCastShadow(sun(90, 30), 10000, false);
  assert.ok(east.x < 0 && Math.abs(east.y) < 1e-9, "sun in the east → shadow left (west)");
  const west = resolveAircraftCastShadow(sun(270, 30), 0, true);
  assert.ok(west.x > 0, "ground contact shadow too");
});

test("shadows grow as the sun sinks and as the plane climbs, within a cap", () => {
  const high = resolveAircraftCastShadow(sun(180, 70), 10000, false);
  const low = resolveAircraftCastShadow(sun(180, 12), 10000, false);
  assert.ok(length(low) > length(high) * 1.5);
  const climb = [0, 5000, 15000, 35000, 45000].map((alt) =>
    length(resolveAircraftCastShadow(sun(180, 40), alt, false)),
  );
  for (let i = 1; i < climb.length; i += 1) assert.ok(climb[i] >= climb[i - 1]);
  for (const e of [1, 3, 8, 20, 45, 89]) {
    for (const alt of [0, 40000]) {
      const s = resolveAircraftCastShadow(sun(200, e), alt, false, 1.8);
      assert.ok(length(s) <= 30 + 1e-9, `capped at e=${e} alt=${alt}`);
    }
  }
  assert.ok(length(resolveAircraftCastShadow(sun(180, 5), 0, true)) <= 3.2 + 1e-9);
  assert.ok(Math.abs(resolveSunShadowLengthFactor(90) - 0.35) < 1e-9);
  assert.equal(resolveSunShadowLengthFactor(-5), 2.2);
});

test("shadows soften with altitude in a few fixed buckets", () => {
  const blur = (alt: number, ground = false) =>
    resolveAircraftCastShadow(sun(180, 40), alt, ground).blur;
  assert.equal(blur(0, true), 0);
  assert.deepEqual([500, 8000, 30000].map((a) => blur(a)), [1, 2, 3]);
  for (let i = 1; i < AIRCRAFT_SHADOW_BLUR_PX.length; i += 1) {
    assert.ok(AIRCRAFT_SHADOW_BLUR_PX[i] > AIRCRAFT_SHADOW_BLUR_PX[i - 1]);
  }
  assert.equal(blur(Number.NaN), 1);
});

test("at night airborne shadows fade out and ground traffic keeps a faint neutral one", () => {
  assert.equal(resolveSunShadowStrength(-6), 0);
  assert.equal(resolveSunShadowStrength(20), 1);
  assert.equal(resolveAircraftCastShadow(sun(250, -8), 20000, false).alpha, 0);
  const ground = resolveAircraftCastShadow(sun(250, -8), 0, true);
  assert.ok(ground.alpha > 0.3 && ground.alpha < 0.6);
  assert.equal(ground.x, 0);
  assert.ok(ground.y > 0 && ground.y < 1.5, "a plain contact shadow under the plane");
  const day = resolveAircraftCastShadow(sun(250, 30), 0, true);
  assert.equal(day.alpha, 1);
});

test("the key light turns with the sun azimuth and is cached", () => {
  const southLook = resolveAircraftModelLook(false, 180);
  assert.equal(southLook, resolveAircraftModelLook(false, 180.8), "snapped and shared");
  assert.equal(resolveAircraftModelLook(false, null), day);
  assert.ok(Math.abs(southLook.lightDir[0]) < 1e-9 && southLook.lightDir[1] < 0, "lit from below");
  assert.ok(Math.abs(Math.hypot(...southLook.lightDir) - 1) < 1e-9);
  assert.equal(southLook.lightDir[2], day.lightDir[2], "same light height");
  const litBottom = shadeForNormal(southLook, [0, -0.7, 0.2]);
  const litTop = shadeForNormal(southLook, [0, 0.7, 0.2]);
  assert.ok(litBottom > litTop);
  // A sprite baked for the base light at (heading - rotation) matches.
  assert.equal(
    resolveSpriteLightBucket(90 - southLook.lightRotationDeg),
    resolveSpriteLightBucket(90 - (180 - BASE_LIGHT_AZIMUTH_DEG)),
  );
});

test("selection lifts the plane with a deeper, softer shadow instead of an outline", () => {
  for (const look of [day, night]) {
    const normal = resolveAircraftShadow(look, false);
    const selected = resolveAircraftShadow(look, true);
    assert.ok(selected.alpha > normal.alpha);
    assert.ok(selected.lift > normal.lift);
    assert.ok(selected.spreadPx > 0);
  }
});

test("wingtip lights stay faint on the day map", () => {
  assert.equal(day.navLightAlpha, 0.1);
  assert.equal(night.navLightAlpha, 1);
});

test("sprite light buckets wrap around the compass", () => {
  assert.equal(resolveSpriteLightBucket(0), 0);
  assert.equal(resolveSpriteLightBucket(359), 0);
  assert.equal(resolveSpriteLightBucket(-22.5), AIRCRAFT_SPRITE_LIGHT_BUCKETS - 1);
  assert.equal(resolveSpriteLightBucket(Number.NaN), 0);
  for (let b = 0; b < AIRCRAFT_SPRITE_LIGHT_BUCKETS; b += 1) {
    assert.equal(resolveSpriteLightBucket(spriteHeadingForBucket(b)), b);
  }
});
