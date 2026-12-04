import assert from "node:assert/strict";
import test from "node:test";

import {
  AIRCRAFT_SPRITE_LIGHT_BUCKETS,
  facetNormalForHeading,
  resolveAircraftCastShadowPx,
  resolveAircraftModelLook,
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

test("the light comes from the upper-left of the screen", () => {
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

test("cast shadows fall down-right and drift with altitude", () => {
  const low = resolveAircraftCastShadowPx(1000, false);
  const high = resolveAircraftCastShadowPx(35000, false);
  const ground = resolveAircraftCastShadowPx(0, true);
  for (const s of [low, high, ground]) {
    assert.ok(s.x > 0 && s.y > 0);
  }
  assert.ok(high.x > low.x && high.y > low.y);
  assert.ok(ground.x < low.x && ground.y < low.y);
  assert.deepEqual(resolveAircraftCastShadowPx(Number.NaN, false), resolveAircraftCastShadowPx(0, false));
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
