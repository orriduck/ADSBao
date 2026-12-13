// White painted-model look shared by the WebGL airframes and the 2D canvas
// fallbacks (silhouette sprite, arrow, dot). Every aircraft reads as a small
// matte-white scale model seen from above, lit by one soft key light that
// comes from the real sun's azimuth (upper-left when the sun is unknown), so
// all planes share the same lit and shaded side whatever their heading.
// Screen axes: x right, y up, z towards the viewer; the map is north-up.

import { clamp, normalizeDegrees, toDegrees, toRadians } from "@/utils/math";
import type { SunPosition } from "@/models/airport/sunPositionModel";

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];
export type Vec3 = readonly [number, number, number];
export type AircraftModelTone = "air" | "ground";

interface AircraftModelShadow {
  alpha: number;
  /** Multiplier on the cast offset; a selected plane floats higher. */
  lift: number;
  /** Soft penumbra drawn this far past the airframe edge (CSS px); 0 = none. */
  spreadPx: number;
  spreadAlpha: number;
}

export interface AircraftModelLook {
  dark: boolean;
  /** Clockwise turn of the key light from the base upper-left light. */
  lightRotationDeg: number;
  albedo: Record<AircraftModelTone, Rgb>;
  /** Body emphasis when an aircraft is selected/focused (shadow stays unchanged). */
  selectedAlbedo: Rgb;
  selectedScale: number;
  lightDir: Vec3;
  halfDir: Vec3;
  ambient: number;
  key: number;
  /** Diffuse wrap: lets the terminator fall off softly instead of a hard line. */
  wrap: number;
  spec: number;
  /** Screen-space falloff across the airframe, brighter towards the light. */
  gradient: number;
  /** Darkest allowed shade, so the shaded side never goes muddy. */
  floor: number;
  shadow: AircraftModelShadow;
  /** Kept identical to `shadow`: selection emphasizes the airframe, not its shadow. */
  selectedShadow: AircraftModelShadow;
  /** Wingtip navigation lights; kept faint on the day map. */
  navLightAlpha: number;
  /** Helicopter rotor: peak colour of the spinning swept disc; parked blades. */
  rotorDisc: Rgba;
  rotorBlade: Rgba;
}

const normalize = (v: Vec3): Vec3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};

/** Base key light; sprites bake against it and pick a rotated bucket. */
export const BASE_LIGHT_DIR = normalize([-0.5, 0.55, 0.67]);
const LIGHT_DIR = BASE_LIGHT_DIR;
const HALF_DIR = halfVector(LIGHT_DIR);
export const BASE_LIGHT_AZIMUTH_DEG = normalizeDegrees(
  toDegrees(Math.atan2(LIGHT_DIR[0], LIGHT_DIR[1])),
);
/** Sun azimuth is snapped to this step so looks (and their caches) are shared. */
const LIGHT_AZIMUTH_STEP_DEG = 5;

const DAY_LOOK: AircraftModelLook = Object.freeze<AircraftModelLook>({
  dark: false,
  lightRotationDeg: 0,
  albedo: { air: [0.72, 0.8, 0.91], ground: [0.6, 0.67, 0.76] },
  selectedAlbedo: [0.85, 0.92, 1],
  selectedScale: 1.15,
  lightDir: LIGHT_DIR,
  halfDir: HALF_DIR,
  ambient: 0.3,
  key: 0.78,
  wrap: 0.12,
  spec: 0.56,
  gradient: 0.12,
  floor: 0.32,
  shadow: { alpha: 0.16, lift: 1, spreadPx: 0, spreadAlpha: 0 },
  selectedShadow: { alpha: 0.18, lift: 1.16, spreadPx: 0, spreadAlpha: 0 },
  navLightAlpha: 0.22,
  rotorDisc: [0.16, 0.18, 0.21, 0.38],
  rotorBlade: [0.22, 0.24, 0.27, 0.86],
});

const NIGHT_LOOK: AircraftModelLook = Object.freeze<AircraftModelLook>({
  dark: true,
  lightRotationDeg: 0,
  albedo: { air: [0.9, 0.905, 0.915], ground: [0.72, 0.725, 0.735] },
  selectedAlbedo: [0.99, 0.99, 1],
  selectedScale: 1.13,
  lightDir: LIGHT_DIR,
  halfDir: HALF_DIR,
  ambient: 0.56,
  key: 0.44,
  wrap: 0.38,
  spec: 0.16,
  gradient: 0.09,
  floor: 0.62,
  shadow: { alpha: 0.13, lift: 1, spreadPx: 0, spreadAlpha: 0 },
  selectedShadow: { alpha: 0.14, lift: 1.15, spreadPx: 0, spreadAlpha: 0 },
  navLightAlpha: 1,
  rotorDisc: [0.95, 0.95, 0.96, 0.5],
  rotorBlade: [0.86, 0.86, 0.87, 0.85],
});

const rotatedLooks = new Map<string, AircraftModelLook>();

/** Light direction turned clockwise (seen from above) by `deg`. */
function rotateLight(light: Vec3, deg: number): Vec3 {
  const r = toRadians(deg);
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return [light[0] * cos + light[1] * sin, -light[0] * sin + light[1] * cos, light[2]];
}

const LIGHT_ELEVATION_STEP_DEG = 4;

/**
 * The look for a theme, with its key light aligned to the real sun azimuth and
 * elevation in world space (+X East, +Y North, +Z Up). Looks are cached per
 * snapped (azimuth, elevation) bucket so per-frame calls allocate nothing.
 */
export function resolveAircraftModelLook(
  isDark: boolean,
  sunAzimuthDeg: number | null = null,
  sunElevationDeg: number | null = null,
): AircraftModelLook {
  const base = isDark ? NIGHT_LOOK : DAY_LOOK;
  if (sunAzimuthDeg == null || !Number.isFinite(sunAzimuthDeg)) return base;
  const step = LIGHT_AZIMUTH_STEP_DEG;
  const snapped = normalizeDegrees(Math.round(sunAzimuthDeg / step) * step);
  const rotation = normalizeDegrees(snapped - BASE_LIGHT_AZIMUTH_DEG);
  const hasElev = sunElevationDeg != null && Number.isFinite(sunElevationDeg);
  // Keep a readable minimum sun elevation (18 deg) near golden hour/night so
  // the 3D form still sculpts cleanly rather than collapsing into flat silhouette.
  const snappedElev = hasElev
    ? Math.round(clamp(sunElevationDeg, 18, 66) / LIGHT_ELEVATION_STEP_DEG) *
      LIGHT_ELEVATION_STEP_DEG
    : -1;
  const key = `${isDark ? 1 : 0}|${snapped}|${snappedElev}`;
  let look = rotatedLooks.get(key);
  if (!look) {
    let lightDir: Vec3;
    if (hasElev) {
      const az = toRadians(snapped);
      const el = toRadians(snappedElev);
      const cosEl = Math.cos(el);
      lightDir = normalize([
        Math.sin(az) * cosEl,
        Math.cos(az) * cosEl,
        Math.sin(el),
      ]);
    } else {
      lightDir = rotateLight(base.lightDir, rotation);
    }
    look = Object.freeze({
      ...base,
      lightRotationDeg: rotation,
      lightDir,
      halfDir: halfVector(lightDir),
    });
    rotatedLooks.set(key, look);
  }
  return look;
}

/**
 * Brightness factor for a surface normal (screen space). Mirrors the GLSL body
 * shader minus its per-pixel gradient so the 2D fallbacks match the 3D models.
 */
/** Blinn half-vector between a light direction and the viewer (+z). */
export function halfVector(light: Vec3): Vec3 {
  return normalize([light[0], light[1], light[2] + 1]);
}

/**
 * Brightness factor for a surface normal (screen space). Mirrors the GLSL body
 * shader minus its per-pixel gradient so the 2D fallbacks match the 3D models.
 * `light` / `half` default to the look's; sprites pass a rotated pair.
 */
export function shadeForNormal(
  look: AircraftModelLook,
  n: Vec3,
  light: Vec3 = look.lightDir,
  half: Vec3 = look.halfDir,
) {
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  const ndl = (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / len;
  const ndh = Math.max(0, (n[0] * half[0] + n[1] * half[1] + n[2] * half[2]) / len);
  const diffuse = clamp((ndl + look.wrap) / (1 + look.wrap), 0, 1);
  return clamp(look.ambient + look.key * diffuse + look.spec * ndh ** 24, look.floor, 1.08);
}

export function resolveAircraftShadow(look: AircraftModelLook, _selected = false) {
  return look.shadow;
}

export function shadeRgb(look: AircraftModelLook, tone: AircraftModelTone, shade: number): Rgb {
  const a = look.albedo[tone];
  return [Math.min(1, a[0] * shade), Math.min(1, a[1] * shade), Math.min(1, a[2] * shade)];
}

export function rgbCss(rgb: Rgb, alpha = 1) {
  const c = (v: number) => Math.round(clamp(v, 0, 1) * 255);
  return alpha >= 1
    ? `rgb(${c(rgb[0])}, ${c(rgb[1])}, ${c(rgb[2])})`
    : `rgba(${c(rgb[0])}, ${c(rgb[1])}, ${c(rgb[2])}, ${Math.round(alpha * 1000) / 1000})`;
}

/** Penumbra width (CSS px) of each softness bucket, ground to cruise. */
export const AIRCRAFT_SHADOW_BLUR_PX = Object.freeze([0.85, 1.7, 3.0, 4.6]);
const SHADOW_MAX_PX = 28;
const SHADOW_LIFTED_MAX_PX = 34;
const GROUND_SHADOW_MAX_PX = 2.4;
const NIGHT_CONTACT_ALPHA = 0.52;
const NEUTRAL_CONTACT = Object.freeze({ x: 0, y: 0.8 });
/** Used when the map has no position to place the sun (upper-left, mid-sky). */
const FALLBACK_SUN: SunPosition = Object.freeze({
  azimuthDeg: BASE_LIGHT_AZIMUTH_DEG,
  elevationDeg: 40,
});

export interface AircraftCastShadow {
  /** Screen offset (CSS px, y down) of the shadow from the airframe. */
  x: number;
  y: number;
  /** Multiplier on the look's shadow alpha: 0 = no shadow. */
  alpha: number;
  /** Index into AIRCRAFT_SHADOW_BLUR_PX. */
  blur: number;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** How much the sun casts shadows: 0 at night, 1 from ~8 degrees up. */
export function resolveSunShadowStrength(elevationDeg: number) {
  return smoothstep(-2, 8, elevationDeg);
}

/** Shadow length factor: short under a high sun, long (capped) under a low one. */
export function resolveSunShadowLengthFactor(elevationDeg: number) {
  const e = toRadians(clamp(elevationDeg, 1, 90));
  return clamp(0.35 + 0.65 / Math.tan(e), 0.35, 2.2);
}

export function resolveAircraftShadowBlurBucket(altitudeFt: number, onGround: boolean) {
  if (onGround) return 0;
  const alt = Number.isFinite(altitudeFt) ? altitudeFt : 0;
  if (alt < 4000) return 1;
  if (alt < 15000) return 2;
  return 3;
}

interface CachedSunShadowBasis {
  strength: number;
  lengthFactor: number;
  dirX: number;
  dirY: number;
}

let cachedSunInput: SunPosition | null = null;
let cachedSunBasis: CachedSunShadowBasis | null = null;

function resolveSunShadowBasis(sun: SunPosition): CachedSunShadowBasis {
  if (sun === cachedSunInput && cachedSunBasis) {
    return cachedSunBasis;
  }
  const { azimuthDeg, elevationDeg } = sun;
  const az = toRadians(azimuthDeg);
  const basis: CachedSunShadowBasis = {
    strength: resolveSunShadowStrength(elevationDeg),
    lengthFactor: resolveSunShadowLengthFactor(elevationDeg),
    dirX: -Math.sin(az),
    dirY: Math.cos(az),
  };
  cachedSunInput = sun;
  cachedSunBasis = basis;
  return basis;
}

/**
 * Cast shadow for the sun: it falls away from the sun azimuth, grows longer as
 * the sun sinks and as the plane climbs, softens with altitude and fades out
 * after sunset, where a plane on the ground keeps a faint neutral contact
 * shadow. `lift` stretches it for a selected (lifted) plane.
 */
export function resolveAircraftCastShadow(
  sun: SunPosition | null,
  altitudeFt: number,
  onGround: boolean,
  lift = 1,
): AircraftCastShadow {
  const { strength, lengthFactor, dirX, dirY } = resolveSunShadowBasis(
    sun ?? FALLBACK_SUN,
  );
  const blur = resolveAircraftShadowBlurBucket(altitudeFt, onGround);
  if (onGround) {
    const length = Math.min(GROUND_SHADOW_MAX_PX, 1.3 * lengthFactor) * lift;
    return {
      x: NEUTRAL_CONTACT.x + (dirX * length - NEUTRAL_CONTACT.x) * strength,
      y: NEUTRAL_CONTACT.y + (dirY * length - NEUTRAL_CONTACT.y) * strength,
      alpha: NIGHT_CONTACT_ALPHA + (1 - NIGHT_CONTACT_ALPHA) * strength,
      blur,
    };
  }
  const alt = Number.isFinite(altitudeFt) ? Math.max(0, altitudeFt) : 0;
  // Non-linear height curve: shadows snap close to the belly below 2,500 ft so
  // final approach & touchdown read tangibly, while cruise jets float cleanly above.
  const lowApproachT = clamp(alt / 2500, 0, 1);
  const cruiseT = clamp(alt / 35000, 0, 1);
  const baseOffsetPx = 1.6 + 2.8 * lowApproachT + 11.5 * Math.pow(cruiseT, 0.82);
  const length = Math.min(
    SHADOW_LIFTED_MAX_PX,
    Math.min(SHADOW_MAX_PX, baseOffsetPx * lengthFactor) * lift,
  );
  return {
    x: dirX * length,
    y: dirY * length,
    alpha: strength * (1 - 0.42 * cruiseT),
    blur,
  };
}

/**
 * Normal of a flat airframe facet tilted `slopeRad` about the plane's long axis
 * (negative = left, port side), rotated to screen space for a heading in
 * degrees clockwise from screen-up.
 */
export function facetNormalForHeading(headingDeg: number, slopeRad: number): Vec3 {
  const h = toRadians(headingDeg);
  const s = Math.sin(slopeRad);
  return [s * Math.cos(h), -s * Math.sin(h), Math.cos(slopeRad)];
}

export const AIRCRAFT_SPRITE_LIGHT_BUCKETS = 16;

/**
 * Silhouette sprites rotate with heading but the light stays fixed on screen,
 * so the baked light angle is quantised: one sprite per bucket, reused by every
 * plane of that type whose heading falls in it. Sprites bake against the base
 * light, so a rotated light is a heading offset: pass
 * `heading - look.lightRotationDeg`.
 */
export function resolveSpriteLightBucket(
  headingDeg: number,
  buckets = AIRCRAFT_SPRITE_LIGHT_BUCKETS,
) {
  const h = Number.isFinite(headingDeg) ? headingDeg : 0;
  const step = 360 / buckets;
  return ((Math.round(h / step) % buckets) + buckets) % buckets;
}

export function spriteHeadingForBucket(
  bucket: number,
  buckets = AIRCRAFT_SPRITE_LIGHT_BUCKETS,
) {
  return (bucket * 360) / buckets;
}
