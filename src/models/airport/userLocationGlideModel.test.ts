import assert from "node:assert/strict";
import { test } from "vitest";
import {
  USER_LOCATION_GLIDE_MAX_MS,
  beginUserLocationGlide,
  isUserLocationGliding,
  userLocationGlidePosition,
} from "@/hooks/userLocationGlideModel";

const START = { lat: 42.35, lon: -71.06 };
// ~28 m north: one second of driving at 100 km/h.
const NEXT = { lat: 42.35025, lon: -71.06 };

test("the first fix snaps without a glide", () => {
  const glide = beginUserLocationGlide(null, START, 1_000);
  assert.equal(glide.durationMs, 0);
  assert.deepEqual(userLocationGlidePosition(glide, 1_000), START);
  assert.equal(isUserLocationGliding(glide, 1_000), false);
});

test("a driving fix glides over the interval since the previous fix", () => {
  const first = beginUserLocationGlide(null, START, 1_000);
  const glide = beginUserLocationGlide(first, NEXT, 2_000);
  assert.equal(glide.durationMs, 1_000);
  assert.equal(isUserLocationGliding(glide, 2_500), true);
  const halfway = userLocationGlidePosition(glide, 2_500);
  assert.ok(Math.abs(halfway.lat - (START.lat + NEXT.lat) / 2) < 1e-9);
  assert.deepEqual(userLocationGlidePosition(glide, 3_000), NEXT);
  assert.equal(isUserLocationGliding(glide, 3_000), false);
});

test("a fix that arrives mid-glide continues from the shown position", () => {
  const first = beginUserLocationGlide(null, START, 0);
  const glide = beginUserLocationGlide(first, NEXT, 1_000);
  const shown = userLocationGlidePosition(glide, 1_200);
  const further = { lat: 42.3505, lon: -71.06 };
  const retarget = beginUserLocationGlide(glide, further, 1_200);
  assert.deepEqual(retarget.from, shown);
  assert.equal(retarget.durationMs, 200);
});

test("a long pause caps the glide duration", () => {
  const first = beginUserLocationGlide(null, START, 0);
  const glide = beginUserLocationGlide(first, NEXT, 30_000);
  assert.equal(glide.durationMs, USER_LOCATION_GLIDE_MAX_MS);
});

test("a relocation snaps instead of sliding across the map", () => {
  const first = beginUserLocationGlide(null, START, 0);
  const far = { lat: 42.45, lon: -71.06 };
  const glide = beginUserLocationGlide(first, far, 1_000);
  assert.equal(glide.durationMs, 0);
  assert.deepEqual(userLocationGlidePosition(glide, 1_000), far);
});

test("an unchanged fix keeps the running glide", () => {
  const first = beginUserLocationGlide(null, START, 0);
  const glide = beginUserLocationGlide(first, NEXT, 1_000);
  assert.equal(beginUserLocationGlide(glide, { ...NEXT }, 1_400), glide);
});

test("a glide across the antimeridian takes the short way", () => {
  const first = beginUserLocationGlide(null, { lat: 0, lon: 179.9999 }, 0);
  const glide = beginUserLocationGlide(first, { lat: 0, lon: -179.9999 }, 1_000);
  const halfway = userLocationGlidePosition(glide, 1_500);
  assert.ok(Math.abs(Math.abs(halfway.lon) - 180) < 1e-6);
});
