// White painted-model look shared by the WebGL airframes and the 2D canvas
// fallbacks (silhouette sprite, arrow, dot). Every aircraft reads as a small
// matte-white scale model seen from above, lit by one soft key light fixed in
// SCREEN space (upper-left), so all planes share the same lit and shaded side
// whatever their heading. Screen axes: x right, y up, z towards the viewer.

import { clamp, toRadians } from "../../../utils/math";

export type Rgb = readonly [number, number, number];
export type Rgba = readonly [number, number, number, number];
export type Vec3 = readonly [number, number, number];
export type AircraftModelTone = "air" | "ground";

export interface AircraftModelShadow {
  alpha: number;
  /** Multiplier on the cast offset; a selected plane floats higher. */
  lift: number;
  /** Soft penumbra drawn this far past the airframe edge (CSS px); 0 = none. */
  spreadPx: number;
  spreadAlpha: number;
}

export interface AircraftModelLook {
  dark: boolean;
  albedo: Record<AircraftModelTone, Rgb>;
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
  /** Selection reads as a deeper, softer shadow under a lifted plane. */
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

const LIGHT_DIR = normalize([-0.5, 0.55, 0.67]);
const HALF_DIR = halfVector(LIGHT_DIR);

const DAY_LOOK: AircraftModelLook = Object.freeze<AircraftModelLook>({
  dark: false,
  albedo: { air: [0.53, 0.53, 0.525], ground: [0.476, 0.476, 0.469] },
  lightDir: LIGHT_DIR,
  halfDir: HALF_DIR,
  ambient: 0.6,
  key: 0.44,
  wrap: 0.35,
  spec: 0.16,
  gradient: 0.06,
  floor: 0.68,
  shadow: { alpha: 0.1, lift: 1, spreadPx: 0, spreadAlpha: 0 },
  selectedShadow: { alpha: 0.16, lift: 1.8, spreadPx: 2.4, spreadAlpha: 0.07 },
  navLightAlpha: 0.1,
  rotorDisc: [0.16, 0.16, 0.18, 0.42],
  rotorBlade: [0.22, 0.22, 0.24, 0.85],
});

const NIGHT_LOOK: AircraftModelLook = Object.freeze<AircraftModelLook>({
  dark: true,
  albedo: { air: [0.86, 0.86, 0.855], ground: [0.7, 0.7, 0.695] },
  lightDir: LIGHT_DIR,
  halfDir: HALF_DIR,
  ambient: 0.5,
  key: 0.48,
  wrap: 0.35,
  spec: 0.08,
  gradient: 0.1,
  floor: 0.55,
  shadow: { alpha: 0.22, lift: 1, spreadPx: 0, spreadAlpha: 0 },
  selectedShadow: { alpha: 0.34, lift: 1.8, spreadPx: 2.6, spreadAlpha: 0.14 },
  navLightAlpha: 1,
  rotorDisc: [0.95, 0.95, 0.96, 0.5],
  rotorBlade: [0.86, 0.86, 0.87, 0.85],
});

export function resolveAircraftModelLook(isDark: boolean): AircraftModelLook {
  return isDark ? NIGHT_LOOK : DAY_LOOK;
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

export function resolveAircraftShadow(look: AircraftModelLook, selected: boolean) {
  return selected ? look.selectedShadow : look.shadow;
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

/**
 * Screen-space offset of the cast shadow, down-right of the airframe (away
 * from the upper-left light). Airborne shadows drift further with altitude; a
 * plane on the ground keeps a tight contact shadow.
 */
export function resolveAircraftCastShadowPx(altitudeFt: number, onGround: boolean) {
  if (onGround) return { x: 0.8, y: 1.1 };
  const alt = Number.isFinite(altitudeFt) ? altitudeFt : 0;
  const t = clamp(alt / 35000, 0.15, 1);
  return { x: 2.5 + t * 5, y: 3.5 + t * 6.5 };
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
 * plane of that type whose heading falls in it.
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
