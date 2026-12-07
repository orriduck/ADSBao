import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeTerrainCastShadowField,
  decodeTerrariumElevationMeters,
  latLonToTilePixel,
  resolveCastShadowSun,
} from "@/models/airport/terrainCastShadowModel";

test("decodes AWS Terrarium RGB pixels to elevation meters", () => {
  assert.equal(decodeTerrariumElevationMeters(128, 0, 0), 0);
  assert.equal(decodeTerrariumElevationMeters(131, 232, 0), 1000);
});

test("mountain ridge casts a broad shadow across the leeward valley away from the sun", () => {
  const width = 48;
  const height = 24;
  const elevations = new Float32Array(width * height);
  // Place a 1200 m north-south mountain ridge at x = 16
  for (let y = 0; y < height; y += 1) {
    for (let x = 14; x <= 18; x += 1) {
      elevations[y * width + x] = 1200;
    }
  }

  // Sun in the west (azimuth 270°, elevation 12°) -> casts shadow EASTWARD (x > 18)
  const field = computeTerrainCastShadowField({
    elevations,
    width,
    height,
    metersPerPixel: 400,
    azimuthDeg: 270,
    elevationDeg: 12,
  });

  const windwardVal = field[12 * width + 8]; // west of ridge (sunlit)
  const leewardNearVal = field[12 * width + 24]; // east of ridge (in valley shadow)
  const leewardMidVal = field[12 * width + 32]; // further east in shadow

  assert.equal(windwardVal, 0, "windward side facing the sun should be sunlit");
  assert.ok(leewardNearVal > 0.5, `near leeward valley should be strongly shadowed (got ${leewardNearVal})`);
  assert.ok(leewardMidVal > 0.15, `broad valley behind ridge should still receive atmospheric shadow (got ${leewardMidVal})`);
});

test("resolveCastShadowSun falls back to oblique western afternoon sun when local sun is down", () => {
  const night = resolveCastShadowSun({ azimuthDeg: 10, elevationDeg: -45 });
  assert.equal(night.azimuthDeg, 265);
  assert.equal(night.elevationDeg, 12);

  const day = resolveCastShadowSun({ azimuthDeg: 245, elevationDeg: 14 });
  assert.equal(day.azimuthDeg, 245);
  assert.equal(day.elevationDeg, 14);
});

test("latLonToTilePixel stays within valid 0..255 tile bounds", () => {
  const res = latLonToTilePixel(37.6213, -122.379, 9);
  assert.ok(res.px >= 0 && res.px <= 255);
  assert.ok(res.py >= 0 && res.py <= 255);
});
