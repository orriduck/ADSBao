import { AIRPORT_MAP_ZOOM_MIN } from "@/config/aviation";
import { clamp, toFiniteNumber } from "@/utils/math";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import {
  SUN_LIGHT_LAYER_ID,
  buildSunLightLayer,
  type SunLightTint,
} from "@/models/airport/sunLightModel";

export const ATMOSPHERIC_HAZE_LAYER_ID = "adsbao-atmospheric-haze";

export const ATMOSPHERIC_HAZE_ZOOM = Object.freeze({
  full: AIRPORT_MAP_ZOOM_MIN,
  clear: 14,
  step: 0.5,
});

// maplibre-gl-leaflet renders the GL map one zoom level below Leaflet.
const MAPLIBRE_ZOOM_OFFSET = -1;

export const ATMOSPHERIC_HAZE_PALETTES = Object.freeze({
  light: Object.freeze({ color: "#8fbce8", maxOpacity: 0.3 }),
  dark: Object.freeze({ color: "#2b4d78", maxOpacity: 0.24 }),
});

type MapLibreLayer = Record<string, any>;
type MapLibreStyle = { layers?: MapLibreLayer[]; [key: string]: any };

export function resolveAtmosphericHazeStrength(zoom: number) {
  if (!Number.isFinite(zoom)) return 0;
  const { full, clear } = ATMOSPHERIC_HAZE_ZOOM;
  const t = Math.min(1, Math.max(0, (clear - zoom) / (clear - full)));
  return t * t * (3 - 2 * t);
}

export function resolveAtmosphericHazePalette(theme: unknown) {
  return isLightMapTheme(theme)
    ? ATMOSPHERIC_HAZE_PALETTES.light
    : ATMOSPHERIC_HAZE_PALETTES.dark;
}

/** Densest veil weather may ask for, whatever the palette. */
const WEATHER_HAZE_MAX_OPACITY = 0.55;
const SM_TO_KM = 1.609344;

// Visibility (km) → haze density, from clear Rayleigh aerial perspective to thick fog.
// Even crystal-clear 10+ km air keeps a visible Rayleigh blue atmospheric column
// when viewed from high altitude (regional zoom), clearing smoothly down to runway zoom.
const VISIBILITY_DENSITY_STOPS: ReadonlyArray<readonly [number, number]> = [
  [0.8, 1.55],
  [1.5, 1.35],
  [3, 1.15],
  [5, 0.92],
  [8, 0.74],
  [10, 0.62],
];

export interface HazeWeather {
  rawVisib?: unknown;
  vis?: unknown;
  wxString?: unknown;
  rawTemp?: unknown;
  rawDewp?: unknown;
}

function parseVisibilityKm(weather: HazeWeather, raw: string) {
  if (/\bCAVOK\b/.test(raw)) return 10;
  const metres = raw.match(/\s(\d{4})(?:NDV)?\s/);
  if (metres) return Number(metres[1]) / 1000;
  const visText = String(weather.vis ?? "");
  const miles =
    toFiniteNumber(weather.rawVisib) ??
    toFiniteNumber(visText.match(/[\d.]+/)?.[0]) ??
    parseStatuteMiles(raw);
  return miles == null ? null : miles * SM_TO_KM;
}

/** "10SM", "P6SM", "1 1/2SM", "1/4SM" from the raw report. */
function parseStatuteMiles(raw: string) {
  const match = raw.match(/\sP?(?:(\d+)\s)?(?:(\d+)\/(\d+)|(\d+))SM\s/);
  if (!match) return null;
  const [, whole, num, den, plain] = match;
  if (plain) return Number(plain);
  return Number(whole ?? 0) + Number(num) / Number(den);
}

function densityForVisibility(km: number) {
  const stops = VISIBILITY_DENSITY_STOPS;
  if (km <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i += 1) {
    const [x1, y1] = stops[i];
    if (km <= x1) {
      const [x0, y0] = stops[i - 1];
      return y0 + ((km - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return stops.at(-1)![1];
}

/**
 * Haze density from the airport's METAR: ~0.1 in CAVOK / 10+ km air, above 1
 * in mist and fog. 1 (the plain zoom haze) when there is no METAR.
 */
export function resolveWeatherHazeDensity(
  weather: HazeWeather | null | undefined,
  raw = "",
) {
  if (!weather) return 1;
  const rawMetar = ` ${String(raw).split(" RMK ")[0]} `;
  const km = parseVisibilityKm(weather, rawMetar);
  let density = km == null ? 1 : densityForVisibility(km);
  const wx = String(weather.wxString ?? "");
  if (/FG\b/.test(wx)) density = Math.max(density, 1.3);
  else if (/\bBR\b/.test(wx)) density = Math.max(density, 0.75);
  else if (/\b(HZ|FU|DU|SA)\b/.test(wx)) density = Math.max(density, 0.6);
  const temp = toFiniteNumber(weather.rawTemp);
  const dew = toFiniteNumber(weather.rawDewp);
  if (temp != null && dew != null && temp - dew <= 2) density += 0.12;
  return Math.round(clamp(density, 0.55, 1.65) * 100) / 100;
}

export function buildAtmosphericHazeOpacityExpression(theme: unknown, density = 1) {
  const maxOpacity = Math.min(
    WEATHER_HAZE_MAX_OPACITY,
    resolveAtmosphericHazePalette(theme).maxOpacity * density,
  );
  const { full, clear, step } = ATMOSPHERIC_HAZE_ZOOM;
  const stops: number[] = [];
  for (let zoom = full; zoom <= clear + 1e-9; zoom += step) {
    const opacity = maxOpacity * resolveAtmosphericHazeStrength(zoom);
    stops.push(zoom + MAPLIBRE_ZOOM_OFFSET, Math.round(opacity * 1000) / 1000);
  }
  return ["interpolate", ["linear"], ["zoom"], ...stops];
}

export function buildAtmosphericHazeLayer({
  theme,
  enabled = true,
  density = 1,
}: {
  theme: unknown;
  enabled?: boolean;
  density?: number;
}): MapLibreLayer {
  return {
    id: ATMOSPHERIC_HAZE_LAYER_ID,
    type: "background",
    layout: { visibility: enabled ? "visible" : "none" },
    paint: {
      "background-color": resolveAtmosphericHazePalette(theme).color,
      "background-opacity": buildAtmosphericHazeOpacityExpression(theme, density),
    },
  };
}

/**
 * Haze and sun light both sit on the geography, under the base-map labels; the
 * aircraft, markers and their hit targets live in Leaflet panes above the map.
 */
export function withAtmosphericHazeLayer(
  style: MapLibreStyle,
  options: {
    theme: unknown;
    enabled?: boolean;
    density?: number;
    sunTint?: SunLightTint;
  },
): MapLibreStyle {
  const layers = (style?.layers || []).filter(
    (layer) =>
      layer?.id !== ATMOSPHERIC_HAZE_LAYER_ID && layer?.id !== SUN_LIGHT_LAYER_ID,
  );
  const symbolIndex = layers.findIndex((layer) => layer?.type === "symbol");
  const insertAt = symbolIndex >= 0 ? symbolIndex : layers.length;
  return {
    ...style,
    layers: [
      ...layers.slice(0, insertAt),
      buildAtmosphericHazeLayer(options),
      buildSunLightLayer(options.sunTint ?? { color: "rgb(255, 255, 255)", opacity: 0 }),
      ...layers.slice(insertAt),
    ],
  };
}
