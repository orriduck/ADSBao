import assert from "node:assert/strict";

import {
  headlightIntensity,
  resolveHeadlightAlpha,
  resolveHeadlightMode,
} from "./aircraftHeadlight";

{
  assert.equal(resolveHeadlightMode({ onGround: false, altitudeFt: 3000, speedKt: 160 }), "landing");
  assert.equal(resolveHeadlightMode({ onGround: false, altitudeFt: 12000, speedKt: 300 }), null);
  assert.equal(resolveHeadlightMode({ onGround: true, altitudeFt: 0, speedKt: 14 }), "taxi");
  assert.equal(resolveHeadlightMode({ onGround: true, altitudeFt: 0, speedKt: 0 }), null);
}

{
  assert.ok(resolveHeadlightAlpha("landing", true, 1) < 0.44);
  assert.ok(resolveHeadlightAlpha("landing", false, 1) < 0.36);
  assert.ok(resolveHeadlightAlpha("taxi", true, 1) < resolveHeadlightAlpha("landing", true, 1));
  assert.equal(resolveHeadlightAlpha("landing", true, 0), 0);
}

{
  // Brightest at the lamp, fading along the axis to nothing at the far end.
  const axis = [0, 0.2, 0.4, 0.6, 0.8, 0.99].map((u) => headlightIntensity(u, 0));
  for (let i = 1; i < axis.length; i += 1) assert.ok(axis[i] < axis[i - 1]);
  assert.ok(axis[axis.length - 1] < 0.01);
  assert.equal(headlightIntensity(1, 0), 0);

  // Sprite borders are dark, so the drawn rectangle never shows.
  for (const v of [-1, 1]) {
    for (const u of [-0.15, 0, 0.3, 0.6, 0.9]) assert.ok(headlightIntensity(u, v) < 0.01);
  }
  assert.ok(headlightIntensity(-0.15, 0) < 0.01);

  // Feathered sides: the edge fades from 90% to 10% over a wide band, not a line.
  for (const u of [0.3, 0.6, 0.85]) {
    const centre = headlightIntensity(u, 0);
    let v90 = 0;
    let v10 = 0;
    for (let v = 0; v <= 1; v += 0.005) {
      const ratio = headlightIntensity(u, v) / centre;
      if (ratio >= 0.9) v90 = v;
      if (ratio >= 0.1) v10 = v;
    }
    assert.ok(v10 - v90 > 0.2, `soft edge at u=${u}`);
  }
}

console.log("aircraftHeadlight.test.ts ok");
