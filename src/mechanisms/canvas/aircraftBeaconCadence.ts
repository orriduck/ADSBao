// Deterministic per-aircraft aviation lighting cadence (anti-collision beacon
// and wingtip white strobe) plus high-altitude contrail geometry. Pure math,
// zero timers, zero per-frame heap allocations.

import { clamp } from "@/utils/math";

const BEACON_PERIOD_MS = 1080;
const AIRBUS_STROBE_PERIOD_MS = 1380;
const BOEING_STROBE_PERIOD_MS = 1220;

export function hashAircraftPhase(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function gaussianPulse(phaseMs: number, centerMs: number, widthMs: number): number {
  const delta = (phaseMs - centerMs) / widthMs;
  const v = Math.exp(-delta * delta);
  return v < 0.02 ? 0 : v;
}

/**
 * Dorsal fuselage red anti-collision beacon intensity (0..1).
 * Pulses softly when airborne or taxiing; off when parked/reduced-motion.
 */
export function resolveAircraftBeaconIntensity({
  id,
  nowMs,
  onGround,
  speedKt,
  reducedMotion = false,
}: {
  id: string;
  nowMs: number;
  onGround: boolean;
  speedKt: number;
  reducedMotion?: boolean;
}): number {
  if (reducedMotion) return 0;
  if (onGround && speedKt <= 0.8) return 0;
  const hash = hashAircraftPhase(id || "ac");
  const offsetMs = hash % BEACON_PERIOD_MS;
  const phase = (nowMs + offsetMs) % BEACON_PERIOD_MS;
  return gaussianPulse(phase, 140, 62);
}

/**
 * Wingtip white strobe intensity (0..1).
 * Airborne only (turned off on ground/taxiway); alternates between Airbus-style
 * double-flash and Boeing-style single-flash based on aircraft hash.
 */
export function resolveAircraftStrobeIntensity({
  id,
  nowMs,
  onGround,
  reducedMotion = false,
}: {
  id: string;
  nowMs: number;
  onGround: boolean;
  reducedMotion?: boolean;
}): number {
  if (reducedMotion || onGround) return 0;
  const hash = hashAircraftPhase(id || "ac");
  const doubleFlash = (hash & 1) === 0;
  if (doubleFlash) {
    const offsetMs = (hash >>> 1) % AIRBUS_STROBE_PERIOD_MS;
    const phase = (nowMs + offsetMs) % AIRBUS_STROBE_PERIOD_MS;
    return Math.max(
      gaussianPulse(phase, 90, 26),
      gaussianPulse(phase, 225, 26) * 0.88,
    );
  }
  const offsetMs = (hash >>> 1) % BOEING_STROBE_PERIOD_MS;
  const phase = (nowMs + offsetMs) % BOEING_STROBE_PERIOD_MS;
  return gaussianPulse(phase, 110, 30);
}

export interface HighAltitudeContrailSpec {
  /** Trailing length behind engine/wing roots in CSS pixels. */
  lengthPx: number;
  /** Half-separation between left and right engine plumes in CSS pixels. */
  wingSpreadPx: number;
  /** Stroke width near the wing root in CSS pixels. */
  widthPx: number;
  /** Peak opacity at the wing root (0..0.18). */
  alpha: number;
}

const CONTRAIL_MIN_ALT_FT = 24_000;
const CONTRAIL_FULL_ALT_FT = 34_000;
const CONTRAIL_MIN_SPEED_KT = 210;

/**
 * Restrained monochrome contrail parameters for high-altitude cruising jets.
 * Returns null for ground traffic, low-altitude terminal traffic, and helicopters.
 */
export function resolveContrailSpec({
  altitudeFt,
  speedKt,
  onGround,
  isHelicopter,
  sizePx,
  isDark,
  opacity,
  reducedMotion = false,
}: {
  altitudeFt: number;
  speedKt: number;
  onGround: boolean;
  isHelicopter: boolean;
  sizePx: number;
  isDark: boolean;
  opacity: number;
  reducedMotion?: boolean;
}): HighAltitudeContrailSpec | null {
  if (
    reducedMotion ||
    onGround ||
    isHelicopter ||
    opacity <= 0.1 ||
    !Number.isFinite(altitudeFt) ||
    altitudeFt < CONTRAIL_MIN_ALT_FT ||
    speedKt < CONTRAIL_MIN_SPEED_KT ||
    sizePx < 10
  ) {
    return null;
  }
  const altT = clamp(
    (altitudeFt - CONTRAIL_MIN_ALT_FT) / (CONTRAIL_FULL_ALT_FT - CONTRAIL_MIN_ALT_FT),
    0,
    1,
  );
  const speedT = clamp((speedKt - CONTRAIL_MIN_SPEED_KT) / 180, 0.25, 1);
  const factor = altT * speedT;
  if (factor <= 0.05) return null;

  return {
    lengthPx: sizePx * (0.75 + 1.45 * factor),
    wingSpreadPx: Math.max(1.5, sizePx * 0.115),
    widthPx: Math.max(1.0, sizePx * 0.055),
    alpha: (isDark ? 0.13 : 0.17) * factor * opacity,
  };
}
