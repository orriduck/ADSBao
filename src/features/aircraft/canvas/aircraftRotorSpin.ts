// Helicopter rotor motion shared by the WebGL airframes and the 2D fallback.

import { clamp } from "../../../utils/math";

const TURN = Math.PI * 2;
// ~1.75 turns per second: slow enough that the two-sweep disc reads as
// turning at 30-60 fps instead of strobing.
const SPIN_RAD_PER_S = 11;

/**
 * Rotor angle in [0, 2π) for an epoch-ms clock. Wrapped in double precision:
 * float32 sin/cos of the raw ~1e10 rad angle collapses the rotor.
 */
export function resolveRotorSpinRad(nowMs: number) {
  const rad = ((nowMs / 1000) * SPIN_RAD_PER_S) % TURN;
  if (!Number.isFinite(rad)) return 0;
  return rad < 0 ? rad + TURN : rad;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Opacity share of the swept rotor disc at (x, y) in rotor radii, rotor frame
 * with y up: two bright leading edges with motion-blur trails, and a faint
 * rim. The WebGL fragment shader computes the same pattern.
 */
export function rotorSweepAlpha(x: number, y: number, direction: number) {
  const r = Math.hypot(x, y);
  if (r >= 1) return 0;
  const t = (-direction * Math.atan2(y, x)) / Math.PI;
  const trail = (1 - (t - Math.floor(t))) ** 2.5;
  const body = (0.18 + 0.82 * trail) * smoothstep(0.12, 0.55, r);
  const rim = smoothstep(0.84, 0.93, r) * (1 - smoothstep(0.96, 1, r)) * 0.5;
  return clamp(body + rim, 0, 1);
}
