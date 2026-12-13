import assert from "node:assert/strict";
import { test } from "vitest";
import {
  normalizeAltimeterInHg,
  resolveDisplayAltitude,
} from "./barometricAltitudeModel";

test("normalizeAltimeterInHg handles both hPa and inHg", () => {
  assert.equal(normalizeAltimeterInHg(30.22), 30.22);
  const fromHpa = normalizeAltimeterInHg(1023.4);
  assert.ok(fromHpa != null && Math.abs(fromHpa - 30.22) < 0.01);
  assert.equal(normalizeAltimeterInHg(null), null);
  assert.equal(normalizeAltimeterInHg(undefined), null);
  assert.equal(normalizeAltimeterInHg(""), null);
  assert.equal(normalizeAltimeterInHg(5), null);
});

test("resolveDisplayAltitude corrects low-altitude barometric readings with local QNH", () => {
  // High-pressure day (30.32 inHg, +0.40 above standard -> +400 ft)
  // Aircraft near sea-level runway reports -350 ft raw pressure altitude
  const resolved = resolveDisplayAltitude(
    { altitude: -350, alt_baro: -350, onGround: false },
    30.32,
  );
  assert.equal(resolved.altitudeFt, 50);
  assert.equal(resolved.corrected, true);
  assert.equal(resolved.uncorrectedBaro, false);
});

test("resolveDisplayAltitude flags uncorrected barometric altitude when no METAR", () => {
  const resolved = resolveDisplayAltitude(
    { altitude: -275, alt_baro: -275, onGround: false },
    null,
  );
  assert.equal(resolved.altitudeFt, -275);
  assert.equal(resolved.corrected, false);
  assert.equal(resolved.uncorrectedBaro, true);
});

test("resolveDisplayAltitude leaves flight levels (>= 18,000 ft) untouched without asterisk", () => {
  const resolved = resolveDisplayAltitude(
    { altitude: 34000, alt_baro: 34000, onGround: false },
    null,
  );
  assert.equal(resolved.altitudeFt, 34000);
  assert.equal(resolved.corrected, false);
  assert.equal(resolved.uncorrectedBaro, false);
});

test("resolveDisplayAltitude skips ground aircraft and geometric-only readings", () => {
  assert.deepEqual(
    resolveDisplayAltitude({ altitude: 0, onGround: true }, null),
    { altitudeFt: null, corrected: false, uncorrectedBaro: false },
  );
  assert.deepEqual(
    resolveDisplayAltitude({ altitude: 1200, alt_geom: 1200, onGround: false }, null),
    { altitudeFt: 1200, corrected: false, uncorrectedBaro: false },
  );
});
