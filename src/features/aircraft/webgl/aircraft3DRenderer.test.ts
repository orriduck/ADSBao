import assert from "node:assert/strict";
import test from "node:test";

import { resolveRotorSpinRad } from "./aircraft3DRenderer";

test("the rotor angle stays small enough for float32 shaders", () => {
  const now = Date.UTC(2026, 11, 4, 12);
  const a = resolveRotorSpinRad(now);
  assert.ok(a >= 0 && a < Math.PI * 2);
  // 50 ms later the rotor has turned a little, not a random jump.
  const b = resolveRotorSpinRad(now + 50);
  const step = (b - a + Math.PI * 2) % (Math.PI * 2);
  assert.ok(Math.abs(step - 0.55) < 1e-6, `step ${step}`);
  assert.equal(resolveRotorSpinRad(Number.NaN), 0);
});
