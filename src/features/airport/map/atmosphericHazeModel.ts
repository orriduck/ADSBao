import { AIRPORT_MAP_ZOOM_MIN } from "../../../config/aviation";
import { isLightMapTheme } from "./airportMapModel";

export const ATMOSPHERIC_HAZE_LAYER_ID = "adsbao-atmospheric-haze";

export const ATMOSPHERIC_HAZE_ZOOM = Object.freeze({
  full: AIRPORT_MAP_ZOOM_MIN,
  clear: 13.5,
  step: 0.5,
});

// maplibre-gl-leaflet renders the GL map one zoom level below Leaflet.
const MAPLIBRE_ZOOM_OFFSET = -1;

export const ATMOSPHERIC_HAZE_PALETTES = Object.freeze({
  light: Object.freeze({ color: "#c2d8f0", maxOpacity: 0.38 }),
  dark: Object.freeze({ color: "#2f4664", maxOpacity: 0.34 }),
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

export function buildAtmosphericHazeOpacityExpression(theme: unknown) {
  const { maxOpacity } = resolveAtmosphericHazePalette(theme);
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
}: {
  theme: unknown;
  enabled?: boolean;
}): MapLibreLayer {
  return {
    id: ATMOSPHERIC_HAZE_LAYER_ID,
    type: "background",
    layout: { visibility: enabled ? "visible" : "none" },
    paint: {
      "background-color": resolveAtmosphericHazePalette(theme).color,
      "background-opacity": buildAtmosphericHazeOpacityExpression(theme),
    },
  };
}

export function withAtmosphericHazeLayer(
  style: MapLibreStyle,
  options: { theme: unknown; enabled?: boolean },
): MapLibreStyle {
  const layers = (style?.layers || []).filter(
    (layer) => layer?.id !== ATMOSPHERIC_HAZE_LAYER_ID,
  );
  const symbolIndex = layers.findIndex((layer) => layer?.type === "symbol");
  const insertAt = symbolIndex >= 0 ? symbolIndex : layers.length;
  return {
    ...style,
    layers: [
      ...layers.slice(0, insertAt),
      buildAtmosphericHazeLayer(options),
      ...layers.slice(insertAt),
    ],
  };
}
