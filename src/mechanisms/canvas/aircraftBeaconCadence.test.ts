import assert from "node:assert/strict";
import { test } from "vitest";
import {
  resolveAircraftBeaconIntensity,
  resolveAircraftStrobeIntensity,
  resolveContrailSpec,
} from "./aircraftBeaconCadence";

test("aircraftBeaconCadence: beacon and strobe respect ground state, phase diversity, and reduced motion", () => {
  // Parked aircraft stay quiet; taxiing/airborne pulse at least once per cycle
  assert.equal(
    resolveAircraftBeaconIntensity({
      id: "A1B2C3",
      nowMs: 140,
      onGround: true,
      speedKt: 0,
    }),
    0,
  );

  let maxBeacon = 0;
  let maxStrobe = 0;
  for (let t = 0; t < 1400; t += 15) {
    maxBeacon = Math.max(
      maxBeacon,
      resolveAircraftBeaconIntensity({
        id: "A1B2C3",
        nowMs: t,
        onGround: false,
        speedKt: 240,
      }),
    );
    maxStrobe = Math.max(
      maxStrobe,
      resolveAircraftStrobeIntensity({
        id: "A1B2C3",
        nowMs: t,
        onGround: false,
      }),
    );
  }
  assert.ok(maxBeacon > 0.9, "airborne beacon should peak cleanly within one cycle");
  assert.ok(maxStrobe > 0.9, "airborne strobe should flash cleanly within one cycle");

  // Wingtip strobes stay off on the ground and under reduced motion
  assert.equal(
    resolveAircraftStrobeIntensity({
      id: "A1B2C3",
      nowMs: 100,
      onGround: true,
    }),
    0,
  );
  assert.equal(
    resolveAircraftStrobeIntensity({
      id: "A1B2C3",
      nowMs: 100,
      onGround: false,
      reducedMotion: true,
    }),
    0,
  );
});

test("aircraftBeaconCadence: contrails appear only on high-altitude cruising jets", () => {
  assert.equal(
    resolveContrailSpec({
      altitudeFt: 8000,
      speedKt: 260,
      onGround: false,
      isHelicopter: false,
      sizePx: 28,
      isDark: false,
      opacity: 1,
    }),
    null,
  );
  assert.equal(
    resolveContrailSpec({
      altitudeFt: 35000,
      speedKt: 450,
      onGround: false,
      isHelicopter: true,
      sizePx: 28,
      isDark: false,
      opacity: 1,
    }),
    null,
  );

  const cruise = resolveContrailSpec({
    altitudeFt: 35000,
    speedKt: 460,
    onGround: false,
    isHelicopter: false,
    sizePx: 30,
    isDark: false,
    opacity: 1,
  });
  assert.ok(cruise && cruise.lengthPx > 30 && cruise.alpha > 0.1 && cruise.alpha <= 0.18);
});
