import assert from "node:assert/strict";
import test from "node:test";

import { resolveRotorSpinRad, rotorSweepAlpha } from "./aircraftRotorSpin";

const TURN = Math.PI * 2;
const stepBetween = (a: number, b: number) => (b - a + TURN) % TURN;

test("the rotor angle stays within one turn for epoch-ms clocks", () => {
  for (const now of [0, Date.UTC(2026, 11, 4, 12), Date.UTC(2100, 0, 1), -123_456]) {
    const a = resolveRotorSpinRad(now);
    assert.ok(a >= 0 && a < TURN, `${now} -> ${a}`);
  }
  assert.equal(resolveRotorSpinRad(Number.NaN), 0);
  assert.equal(resolveRotorSpinRad(Number.POSITIVE_INFINITY), 0);
});

test("the rotor turns smoothly at 11 rad/s, even across a wrap", () => {
  const now = Date.UTC(2026, 11, 4, 12);
  // 50 ms later the rotor has turned a little, not a random jump.
  const step = stepBetween(resolveRotorSpinRad(now), resolveRotorSpinRad(now + 50));
  assert.ok(Math.abs(step - 0.55) < 1e-5, `step ${step}`);
  // A single frame (16 ms) keeps its precision at today's epoch.
  for (let k = 0; k < 200; k += 1) {
    const t = now + k * 16;
    const s = stepBetween(resolveRotorSpinRad(t), resolveRotorSpinRad(t + 16));
    assert.ok(Math.abs(s - 0.176) < 1e-5, `frame ${k} step ${s}`);
  }
});

test("the swept disc has two bright leading edges and a clear hub", () => {
  assert.equal(rotorSweepAlpha(0, 0, 1), 0, "hub");
  assert.equal(rotorSweepAlpha(1.01, 0, 1), 0, "outside");
  const lead = rotorSweepAlpha(0.7, -0.01, 1);
  const trail = rotorSweepAlpha(0.7, 0.01, 1);
  assert.ok(lead > 0.9 && trail < 0.25, `lead ${lead} trail ${trail}`);
  // Two sweeps per turn, and the opposite direction mirrors the pattern.
  assert.ok(Math.abs(rotorSweepAlpha(-0.7, 0.01, 1) - lead) < 1e-9);
  assert.ok(Math.abs(rotorSweepAlpha(0.7, 0.01, -1) - lead) < 1e-9);
});
