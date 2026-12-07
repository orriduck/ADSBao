import { clamp } from "@/utils/math";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import { resolveSunPosition, type SunPosition } from "@/models/airport/sunPositionModel";

export const SUN_LIGHT_LAYER_ID = "adsbao-sun-light";
export const TERRAIN_HILLSHADE_LAYER_ID = "adsbao_terrain_hillshade";
export const TERRAIN_HILLSHADE_DETAIL_LAYER_ID = "adsbao_terrain_hillshade_detail";
export const SUN_LIGHT_REFRESH_MS = 60_000;
/** Grid (degrees) the map centre snaps to before the sun is recomputed. */
const SUN_LIGHT_AREA_DEG = 1;

export const SUN_LIGHT_TINTS = Object.freeze({
  golden: Object.freeze({ rgb: [255, 184, 112] as const, maxOpacity: 0.075 }),
  blue: Object.freeze({ rgb: [70, 108, 182] as const, maxOpacity: 0.1 }),
});
/** The night style already carries its own light; tint it only half as much. */
const DARK_THEME_TINT_SCALE = 0.5;

export interface SunLightTint {
  color: string;
  opacity: number;
}

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Golden hour: from just below the horizon to about 10 degrees up. */
export function resolveGoldenHourWeight(elevationDeg: number) {
  return smoothstep(-2, 1, elevationDeg) * (1 - smoothstep(6, 16, elevationDeg));
}

/** Blue hour: the sun 4–8 degrees below the horizon, fading into night. */
export function resolveBlueHourWeight(elevationDeg: number) {
  return smoothstep(-10, -6, elevationDeg) * (1 - smoothstep(-3, 0, elevationDeg));
}

export function resolveSunLightTint(
  elevationDeg: number | null | undefined,
  theme: unknown,
): SunLightTint {
  if (elevationDeg == null || !Number.isFinite(elevationDeg)) {
    return { color: "rgb(255, 255, 255)", opacity: 0 };
  }
  const golden = resolveGoldenHourWeight(elevationDeg);
  const blue = resolveBlueHourWeight(elevationDeg);
  const total = golden + blue;
  if (total <= 0.001) return { color: "rgb(255, 255, 255)", opacity: 0 };
  const share = golden / total;
  const mix = (i: number) =>
    Math.round(
      SUN_LIGHT_TINTS.golden.rgb[i] * share + SUN_LIGHT_TINTS.blue.rgb[i] * (1 - share),
    );
  const scale = isLightMapTheme(theme) ? 1 : DARK_THEME_TINT_SCALE;
  const opacity =
    Math.max(
      golden * SUN_LIGHT_TINTS.golden.maxOpacity,
      blue * SUN_LIGHT_TINTS.blue.maxOpacity,
    ) * scale;
  return {
    color: `rgb(${mix(0)}, ${mix(1)}, ${mix(2)})`,
    opacity: Math.round(opacity * 1000) / 1000,
  };
}

/** `?sunTime=2026-12-05T21:30Z` freezes the sun at that instant (preview). */
export function resolveSunTimeOverride(search: string | null | undefined) {
  if (!search) return null;
  const value = new URLSearchParams(search).get("sunTime");
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date : null;
}

export function resolveSunAreaKey(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "";
  const snap = (v: number) => Math.round(v / SUN_LIGHT_AREA_DEG);
  return `${snap(lat)}:${snap(lon)}`;
}

export function resolveSunLight(
  date: Date,
  lat: number,
  lon: number,
): SunPosition | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const sun = resolveSunPosition(date, lat, lon);
  return {
    azimuthDeg: Math.round(sun.azimuthDeg * 10) / 10,
    elevationDeg: Math.round(sun.elevationDeg * 10) / 10,
  };
}

export function buildSunLightLayer(tint: SunLightTint) {
  return {
    id: SUN_LIGHT_LAYER_ID,
    type: "background",
    layout: { visibility: tint.opacity > 0 ? "visible" : "none" },
    paint: {
      "background-color": tint.color,
      "background-opacity": tint.opacity,
    },
  };
}

export interface TerrainAtmosphericShading {
  direction: number;
  detailDirection: number;
  exaggeration: number;
  shadowColor: string;
  highlightColor: string;
  accentColor: string;
  detailShadowColor: string;
  detailHighlightColor: string;
  detailAccentColor: string;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const rgba = (r: number, g: number, b: number, a: number) =>
  `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;

/**
 * Computes physically inspired atmospheric Rayleigh/refractive terrain shading
 * for light-mode hillshade layers from the live solar azimuth and elevation.
 * When the user forces light mode at night (sun below horizon), falls back to
 * a crisp afternoon oblique sun angle so terrain relief stays vivid.
 * Returns null for dark theme or when sun position is unavailable.
 */
export function resolveTerrainAtmosphericShading(
  sun: SunPosition | null | undefined,
  theme: unknown,
): TerrainAtmosphericShading | null {
  if (!isLightMapTheme(theme) || !sun) return null;
  if (!Number.isFinite(sun.azimuthDeg) || !Number.isFinite(sun.elevationDeg)) {
    return null;
  }

  const isDaytime = sun.elevationDeg > 2;
  const effectiveAzimuth = isDaytime ? ((sun.azimuthDeg % 360) + 360) % 360 : 295;
  const effectiveElevation = isDaytime ? sun.elevationDeg : 22;

  const direction = Math.round(effectiveAzimuth * 10) / 10;
  const detailDirection = Math.round(((direction + 345) % 360) * 10) / 10;

  // Grazing low-angle sunlight produces stronger, cooler Rayleigh-scattered shadows
  // on back-lit terrain slopes and warmer refracted highlights on sun-facing slopes.
  const lowSun = 1 - smoothstep(10, 48, effectiveElevation);
  const golden = resolveGoldenHourWeight(effectiveElevation);

  // Shaded slopes: crisp atmospheric blue-slate dark face (deeper & cooler at low sun)
  const shadowR = lerp(42, 26, lowSun);
  const shadowG = lerp(60, 46, lowSun);
  const shadowB = lerp(84, 88, lowSun);
  const shadowAlpha = clamp(0.36 + lowSun * 0.18, 0.34, 0.54);

  // Sun-facing slopes: bright sunlit face warming toward refracted amber-gold at low sun
  const warmMix = Math.max(golden, lowSun * 0.7);
  const hiR = 255;
  const hiG = lerp(252, 232, warmMix);
  const hiB = lerp(242, 184, warmMix);
  const hiAlpha = clamp(0.36 + warmMix * 0.14, 0.34, 0.5);

  const accentAlpha = clamp(0.14 + lowSun * 0.08, 0.12, 0.22);
  const exaggeration = Math.round(clamp(0.86 + lowSun * 0.14, 0.85, 1.0) * 100) / 100;

  return {
    direction,
    detailDirection,
    exaggeration,
    shadowColor: rgba(shadowR, shadowG, shadowB, shadowAlpha),
    highlightColor: rgba(hiR, hiG, hiB, hiAlpha),
    accentColor: rgba(54, 76, 106, accentAlpha),
    detailShadowColor: rgba(shadowR, shadowG, shadowB, shadowAlpha * 0.56),
    detailHighlightColor: rgba(hiR, hiG, hiB, hiAlpha * 0.52),
    detailAccentColor: rgba(54, 76, 106, accentAlpha * 0.55),
  };
}
