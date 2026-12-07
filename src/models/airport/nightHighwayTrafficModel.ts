// GPU-native aerial night lighting for dark vector base maps:
//   1. Soft warm sodium-amber bloom under motorways and major arterials
//   2. Four directional irregular-dasharray highway traffic glint layers
//      (warm-white headlights on +offset, ruby-amber taillights on -offset)
//
// Designed for near-zero FPS impact:
//   - All geometry comes directly from existing `transportation` vector tiles.
//   - Animation only updates scalar `line-opacity` GPU uniforms at ~10 Hz
//     (no dasharray rebuilds, no GeoJSON churn, no Canvas 2D overhead).

export type NightTrafficGlintSpec = {
  id: string;
  color: string;
  offsetPx: number;
  dasharray: number[];
  blurPx: number;
  periodSec: number;
  secondaryPeriodSec: number;
  phaseRad: number;
  minOpacity: number;
  maxOpacity: number;
};

export const NIGHT_ARTERIAL_GLOW_LAYER_ID = "adsbao_night_arterial_glow";
export const NIGHT_MOTORWAY_GLOW_LAYER_ID = "adsbao_night_motorway_glow";

export const NIGHT_TRAFFIC_GLINT_SPECS: readonly NightTrafficGlintSpec[] = Object.freeze([
  {
    id: "adsbao_night_traffic_head_a",
    color: "#fff5d6",
    offsetPx: 1.15,
    dasharray: [0.18, 6.3, 0.14, 13.7, 0.22, 9.1],
    blurPx: 0.7,
    periodSec: 3.9,
    secondaryPeriodSec: 7.3,
    phaseRad: 0.0,
    minOpacity: 0.16,
    maxOpacity: 0.88,
  },
  {
    id: "adsbao_night_traffic_head_b",
    color: "#ffe6a8",
    offsetPx: 1.15,
    dasharray: [0.15, 11.4, 0.2, 5.2, 0.14, 15.8],
    blurPx: 0.8,
    periodSec: 5.7,
    secondaryPeriodSec: 9.1,
    phaseRad: 2.1,
    minOpacity: 0.12,
    maxOpacity: 0.78,
  },
  {
    id: "adsbao_night_traffic_tail_a",
    color: "#ff5c33",
    offsetPx: -1.15,
    dasharray: [0.16, 7.9, 0.14, 14.3, 0.2, 6.7],
    blurPx: 0.85,
    periodSec: 4.6,
    secondaryPeriodSec: 8.2,
    phaseRad: 1.1,
    minOpacity: 0.15,
    maxOpacity: 0.84,
  },
  {
    id: "adsbao_night_traffic_tail_b",
    color: "#ff8247",
    offsetPx: -1.15,
    dasharray: [0.14, 12.6, 0.18, 5.8, 0.15, 10.9],
    blurPx: 0.9,
    periodSec: 6.3,
    secondaryPeriodSec: 10.7,
    phaseRad: 3.7,
    minOpacity: 0.12,
    maxOpacity: 0.74,
  },
]);

export const NIGHT_AERIAL_LAYER_IDS: readonly string[] = Object.freeze([
  NIGHT_ARTERIAL_GLOW_LAYER_ID,
  NIGHT_MOTORWAY_GLOW_LAYER_ID,
  ...NIGHT_TRAFFIC_GLINT_SPECS.map((spec) => spec.id),
]);

const NIGHT_AERIAL_LAYER_ID_SET = new Set(NIGHT_AERIAL_LAYER_IDS);

export function computeNightTrafficLayerOpacity(
  spec: NightTrafficGlintSpec,
  elapsedSec: number,
): number {
  const wave1 = Math.sin((elapsedSec * Math.PI * 2) / spec.periodSec + spec.phaseRad);
  const wave2 = Math.sin(
    (elapsedSec * Math.PI * 2) / spec.secondaryPeriodSec + spec.phaseRad * 1.7,
  );
  // Blend two incommensurate harmonics for organic non-repeating shimmer
  const normalized = (wave1 * 0.65 + wave2 * 0.35 + 1) * 0.5;
  const eased = normalized * normalized * (3 - 2 * normalized);
  return Number(
    (spec.minOpacity + (spec.maxOpacity - spec.minOpacity) * eased).toFixed(3),
  );
}

type MapLibreStyleLike = {
  sources?: Record<string, Record<string, unknown>>;
  layers?: Record<string, unknown>[];
  [key: string]: unknown;
};

function findTransportationSourceId(style: MapLibreStyleLike): string | null {
  const layers = Array.isArray(style?.layers) ? style.layers : [];
  for (const layer of layers) {
    if (layer?.["source-layer"] === "transportation" && typeof layer.source === "string") {
      return layer.source;
    }
  }
  const sources = style?.sources;
  if (sources && typeof sources === "object") {
    if (sources.openmaptiles) return "openmaptiles";
    const firstVector = Object.entries(sources).find(([, src]) => src?.type === "vector");
    if (firstVector) return firstVector[0];
  }
  return null;
}

function resolveGlowInsertIndex(layers: Record<string, unknown>[]): number {
  const firstRoadIdx = layers.findIndex((layer) => {
    if (layer?.type !== "line") return false;
    const id = String(layer?.id || "").toLowerCase();
    const srcLayer = String(layer?.["source-layer"] || "").toLowerCase();
    return srcLayer === "transportation" || id.includes("road") || id.includes("highway");
  });
  return firstRoadIdx >= 0 ? firstRoadIdx : layers.length;
}

function resolveTrafficInsertIndex(layers: Record<string, unknown>[]): number {
  let lastRoadIdx = -1;
  for (let i = 0; i < layers.length; i += 1) {
    const layer = layers[i];
    if (layer?.type !== "line") continue;
    const id = String(layer?.id || "").toLowerCase();
    const srcLayer = String(layer?.["source-layer"] || "").toLowerCase();
    if (srcLayer === "transportation" || id.includes("road") || id.includes("highway")) {
      lastRoadIdx = i;
    }
  }
  if (lastRoadIdx >= 0) return lastRoadIdx + 1;
  const firstSymbol = layers.findIndex((layer) => layer?.type === "symbol");
  return firstSymbol >= 0 ? firstSymbol : layers.length;
}

export function injectNightAerialLightLayers<T extends MapLibreStyleLike>(
  style: T,
  { theme = "dark" }: { theme?: string } = {},
): T {
  if (theme !== "dark" || !style || !Array.isArray(style.layers)) return style;

  const sourceId = findTransportationSourceId(style);
  if (!sourceId) return style;

  const cleaned = style.layers.filter(
    (layer) => !NIGHT_AERIAL_LAYER_ID_SET.has(String(layer?.id || "")),
  );

  const glowLayers: Record<string, unknown>[] = [
    {
      id: NIGHT_ARTERIAL_GLOW_LAYER_ID,
      type: "line",
      source: sourceId,
      "source-layer": "transportation",
      minzoom: 9,
      filter: ["all", ["in", "class", "primary", "secondary"], ["!=", "brunnel", "tunnel"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#d8923e",
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.2, 12, 4.5, 15, 9],
        "line-blur": ["interpolate", ["linear"], ["zoom"], 9, 3.5, 14, 6.5],
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0.06, 12, 0.11, 15, 0.14],
      },
    },
    {
      id: NIGHT_MOTORWAY_GLOW_LAYER_ID,
      type: "line",
      source: sourceId,
      "source-layer": "transportation",
      minzoom: 7,
      filter: ["all", ["in", "class", "motorway", "trunk"], ["!=", "brunnel", "tunnel"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#f2a849",
        "line-width": ["interpolate", ["linear"], ["zoom"], 7, 3.5, 11, 8.5, 15, 17],
        "line-blur": ["interpolate", ["linear"], ["zoom"], 7, 4.5, 12, 7.5, 15, 11],
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.14, 11, 0.24, 15, 0.3],
      },
    },
  ];

  const trafficLayers: Record<string, unknown>[] = NIGHT_TRAFFIC_GLINT_SPECS.map((spec) => ({
    id: spec.id,
    type: "line",
    source: sourceId,
    "source-layer": "transportation",
    minzoom: 8,
    filter: ["all", ["in", "class", "motorway", "trunk"], ["!=", "brunnel", "tunnel"]],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": spec.color,
      "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1.1, 11, 1.65, 14, 2.3],
      "line-offset": ["interpolate", ["linear"], ["zoom"], 8, spec.offsetPx * 0.65, 12, spec.offsetPx, 15, spec.offsetPx * 1.45],
      "line-dasharray": spec.dasharray,
      "line-blur": spec.blurPx,
      "line-opacity": computeNightTrafficLayerOpacity(spec, 0),
    },
  }));

  const glowIdx = resolveGlowInsertIndex(cleaned);
  const withGlow = [
    ...cleaned.slice(0, glowIdx),
    ...glowLayers,
    ...cleaned.slice(glowIdx),
  ];

  const trafficIdx = resolveTrafficInsertIndex(withGlow);
  const withTraffic = [
    ...withGlow.slice(0, trafficIdx),
    ...trafficLayers,
    ...withGlow.slice(trafficIdx),
  ];

  return {
    ...style,
    layers: withTraffic,
  };
}
