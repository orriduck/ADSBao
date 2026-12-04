import assert from "node:assert/strict";
import test from "node:test";

import { AIRCRAFT_ICON_EXTENT_M } from "../../../utils/aircraftIconExtents";
import {
  AIRCRAFT_MIN_HIT_RADIUS_PX,
  AIRCRAFT_ZOOM_SIZE_CURVE,
  createAircraftSizer,
  metersPerPixel,
  resolveAircraftDisplayPx,
  resolveAircraftFloorPx,
  resolveAircraftHitRadiusPx,
  resolveAircraftSpriteRasterPx,
} from "./aircraftZoomSizeModel";

const BOS_LAT = 42.36;
const C172 = AIRCRAFT_ICON_EXTENT_M.c172;
const A320 = AIRCRAFT_ICON_EXTENT_M.a320;
const B744 = AIRCRAFT_ICON_EXTENT_M.b744;

const near = (actual: number, expected: number, tolerance = 0.15) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected} ±${tolerance}, got ${actual}`,
  );

test("metres per pixel follows Web Mercator", () => {
  near(metersPerPixel(0, 0), 156_543.03, 0.01);
  near(metersPerPixel(0, 10) * 1024, 156_543.03, 0.01);
  near(metersPerPixel(60, 10), metersPerPixel(0, 10) / 2, 0.001);
});

test("visibility floor grows smoothly from zoom 9 to zoom 13", () => {
  assert.equal(resolveAircraftFloorPx(8), 15);
  assert.equal(resolveAircraftFloorPx(9), 15);
  near(resolveAircraftFloorPx(11), 19.5);
  assert.equal(resolveAircraftFloorPx(13), 24);
  assert.equal(resolveAircraftFloorPx(16), 24);
});

test("zoomed out, glyphs shrink but stay visible and keep size order", () => {
  const size = createAircraftSizer(9, BOS_LAT);
  near(size(C172), AIRCRAFT_ZOOM_SIZE_CURVE.minPx);
  near(size(A320), 15);
  near(size(B744), 20.3);
  assert.ok(size(B744) > size(A320));
  assert.ok(size(A320) > size(C172));
});

test("at airport zoom, glyphs keep roughly the previous on-map size", () => {
  const size = createAircraftSizer(13, BOS_LAT);
  near(size(C172), 16.8);
  near(size(A320), 24);
  near(size(B744), 32.6);
});

test("close to the ground, big jets approach their real size", () => {
  const zoom = 16;
  const realPx = (extentM: number) => extentM / metersPerPixel(BOS_LAT, zoom);
  const size = createAircraftSizer(zoom, BOS_LAT);
  assert.ok(size(B744) >= realPx(B744));
  assert.ok(size(B744) / realPx(B744) < 1.05);
  assert.ok(size(A320) / realPx(A320) < 1.2);
  // Light singles stay at their floor rather than shrinking to a few pixels.
  assert.ok(size(C172) > realPx(C172) * 2);
});

test("size never decreases as the map zooms in", () => {
  for (const extent of [C172, A320, B744]) {
    let previous = 0;
    for (let zoom = 2; zoom <= 16; zoom += 0.25) {
      const px = resolveAircraftDisplayPx(extent, zoom, BOS_LAT);
      assert.ok(px >= previous - 1e-9, `extent ${extent} at zoom ${zoom}`);
      previous = px;
    }
  }
});

test("size stays within the clamp at every zoom and latitude", () => {
  const { minPx, maxPx } = AIRCRAFT_ZOOM_SIZE_CURVE;
  for (const lat of [0, 42, 70]) {
    for (const zoom of [2, 9, 13, 16, 18]) {
      for (const extent of [5, A320, 120]) {
        const px = resolveAircraftDisplayPx(extent, zoom, lat);
        assert.ok(px >= minPx && px <= maxPx, `${extent}m z${zoom} lat${lat}`);
      }
    }
  }
});

test("bad inputs fall back to an A320-class glyph at airport zoom", () => {
  const size = createAircraftSizer(undefined, undefined);
  near(size(Number.NaN), 24, 0.5);
});

test("tap targets keep a usable minimum and grow with large glyphs", () => {
  assert.equal(resolveAircraftHitRadiusPx(12, false), AIRCRAFT_MIN_HIT_RADIUS_PX.finePointer);
  assert.equal(resolveAircraftHitRadiusPx(12, true), AIRCRAFT_MIN_HIT_RADIUS_PX.coarsePointer);
  assert.equal(AIRCRAFT_MIN_HIT_RADIUS_PX.coarsePointer * 2, 44);
  assert.equal(resolveAircraftHitRadiusPx(60, true), 30);
});

test("sprites rasterise at a half-octave size at or above the drawn size", () => {
  assert.equal(resolveAircraftSpriteRasterPx(16), 16);
  assert.equal(resolveAircraftSpriteRasterPx(17), 22.6);
  assert.equal(resolveAircraftSpriteRasterPx(24), 32);
  for (const px of [11, 14, 19, 26, 43, 90]) {
    const raster = resolveAircraftSpriteRasterPx(px);
    assert.ok(raster >= px && raster <= px * Math.SQRT2 + 0.1);
  }
});
