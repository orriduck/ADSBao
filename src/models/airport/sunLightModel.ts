import { clamp } from "@/utils/math";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import { resolveSunPosition, type SunPosition } from "@/models/airport/sunPositionModel";

export const SUN_LIGHT_LAYER_ID = "adsbao-sun-light";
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
