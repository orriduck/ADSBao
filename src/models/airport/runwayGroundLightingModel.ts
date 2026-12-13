// Unified, continuous-LOD optical runway & taxiway ground lighting model (night).
//
// Replaces the previous dual-scheme architecture (blurred SVG approach wedges at
// far/mid zoom + hard pop-in dashed SVG lines at detail zoom) with ONE cohesive
// physically-inspired optical light scene across ALL zooms (z9..z15):
//
//   • Far zoom (z9–11.5):   continuous warm optical light ribbons + subtle green
//                           arrival threshold & forward ALS lead-in axis glow
//                           (for BOTH focal and visible nearby airports).
//   • Mid zoom (z11.5–13):  smooth crossfade from ribbon into individual pinpoint
//                           edge rows, green threshold bar, red stop-end bar,
//                           ALS lead-in barlets + sequenced "rabbit" strobes.
//   • Detail zoom (z13–15): full ICAO/FAA night airfield lighting — HIRL edge
//                           lights (white middle + amber last-600m caution),
//                           centerline lights, threshold/end bars, MALSR/ALSF-2
//                           approach lighting + 300m decision crossbar + rabbit
//                           strobes + REIL, 4-lamp PAPI (2 white / 2 red), and
//                           blue-edge + green-centerline taxiway lighting.

import {
  buildRenderableAirportSurfaceFeatureCollection,
  buildRunwayMapFromSurfaceMap,
  lineCoordinateAtProgress,
  offsetCoordinate,
  runwayVectorFromCoordinates,
  runwayWidthMeters,
  type Coordinate2D,
} from "@/models/airport/runwayAnnotationModel";
import {
  runwayEndKey,
  type ActiveRunwayAnalysis,
} from "@/models/airport/activeRunwayModel";
import { clamp } from "@/utils/math";

export type RunwayLampColor = "white" | "amber" | "green" | "red" | "blue" | "strobe";

export type RunwayLampRole =
  | "edge"
  | "edge-caution"
  | "centerline"
  | "threshold"
  | "endbar"
  | "als"
  | "als-crossbar"
  | "als-rabbit"
  | "reil"
  | "papi-white"
  | "papi-red";

export type RunwayLampFixture = {
  lat: number;
  lon: number;
  color: RunwayLampColor;
  role: RunwayLampRole;
  /** Base optical intensity (0..1) before zoom LOD & standby dimming */
  intensity: number;
  /** Relative optical sprite scale (1.0 = standard HIRL edge lamp) */
  sizeScale: number;
  /** Runway width in meters (drives continuous edgeGapPx LOD on screen) */
  widthMeters: number;
  /** Minimum edgeGapPx where this lamp begins fading in */
  minEdgeGapPx: number;
  /** edgeGapPx at which this lamp reaches full intensity */
  fullEdgeGapPx: number;
  /** Sequence phase [0..1) for animated strobes (ALS rabbit & REIL); null = steady */
  strobePhase: number | null;
  /** True for non-active/standby runways when activeRunways is known */
  inactive: boolean;
  /** True for nearby-airport fixtures (rendered softly at high zoom) */
  nearby: boolean;
};

export type ActiveArrivalAxis = {
  lat: number;
  lon: number;
  /** Point ~720m outward along the extended approach centerline */
  alsEndLat: number;
  alsEndLon: number;
};

export type RunwayRibbonSegment = {
  startLat: number;
  startLon: number;
  endLat: number;
  endLon: number;
  midLat: number;
  widthMeters: number;
  lengthMeters: number;
  activeArrivalAxes: ActiveArrivalAxis[];
  inactive: boolean;
  nearby: boolean;
};

export type TaxiwayLightPath = {
  points: Array<{ lat: number; lon: number }>;
  kind: "taxiway" | "taxilane";
  centerlineLamps: Array<{ lat: number; lon: number }>;
};

export type RunwayLightingScene = {
  ribbons: RunwayRibbonSegment[];
  lamps: RunwayLampFixture[];
  taxiways: TaxiwayLightPath[];
  hasAnimatedStrobes: boolean;
};

export type RunwayLodWeights = {
  /** Opacity of the continuous optical ribbon (1 at far zoom → 0.14 ambient wash at close zoom) */
  ribbonAlpha: number;
  /** Opacity of subtle forward ALS optical axis glow on the ribbon */
  alsGlowAlpha: number;
  /** Optical lamp sprite scale multiplier for the current zoom */
  lampScale: number;
  /** Smooth fade-in alpha [0..1] for taxiway blue/green lighting (z12.6 → z13.6) */
  taxiwayAlpha: number;
};

const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;
const METERS_PER_DEGREE_LAT = 111_320;

const CAUTION_FRACTION = 0.2;
const CAUTION_MAX_METERS = 600;
const EDGE_LAMP_SPACING_METERS = 60;
const CENTERLINE_LAMP_SPACING_METERS = 45;
const ALS_LENGTH_METERS = 720;
const ALS_STATION_STEP_METERS = 90;
const ALS_DECISION_BAR_METERS = 300;
const REIL_OUTBOARD_METERS = 13;
const PAPI_PAST_THRESHOLD_METERS = 300;
const PAPI_BASE_OUTBOARD_METERS = 16;
const PAPI_LAMP_STEP_METERS = 8;
const TAXIWAY_LAMP_SPACING_METERS = 34;

export const STANDBY_RUNWAY_LIGHT_SCALE = 0.24;
export const NEARBY_RUNWAY_LIGHT_SCALE = 0.72;
export const STROBE_CYCLE_SEC = 0.62;

const isCoordinate2D = (value: unknown): value is Coordinate2D =>
  Array.isArray(value) &&
  value.length === 2 &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1]);

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

export const metersPerPixelAt = (lat: number, zoom: number): number =>
  (EARTH_CIRCUMFERENCE_METERS * Math.cos((lat * Math.PI) / 180)) /
  (256 * 2 ** zoom);

export const runwayEdgeGapPx = (
  widthMeters: number,
  lat: number,
  zoom: number,
): number => {
  if (!Number.isFinite(widthMeters) || !Number.isFinite(lat) || !Number.isFinite(zoom)) {
    return 10;
  }
  return widthMeters / metersPerPixelAt(lat, zoom);
};

export const resolveRunwayLodWeights = (
  edgeGapPx: number,
  zoom: number,
): RunwayLodWeights => {
  // Smooth continuous handoff: full optical ribbon when edges are < 3px apart,
  // fading gracefully to a delicate warm runway reflection wash (0.14) once
  // individual HIRL bulbs resolve cleanly above ~8.5px gap.
  const bulbResolved = smoothstep(2.8, 8.8, edgeGapPx);
  const ribbonAlpha = 1 - bulbResolved * 0.86;
  // Subtle forward ALS lead-in axis glow peaks at mid/approach zoom and hands
  // off to crisp discrete ALS barlets & rabbit strobes at detail zoom.
  const alsGlowAlpha =
    smoothstep(9.2, 11.2, zoom) * (1 - smoothstep(13.2, 14.4, zoom) * 0.65);
  const lampScale = clamp(0.66 + (zoom - 11.5) * 0.14, 0.56, 1.18);
  const taxiwayAlpha = smoothstep(12.2, 13.3, zoom);
  return { ribbonAlpha, alsGlowAlpha, lampScale, taxiwayAlpha };
};

/**
 * Smooth optical xenon flash envelope for sequenced ALS "rabbit" & REIL strobes.
 * Produces a crisp bright flash peak with a brief phosphor afterglow tail.
 */
export const strobeFlashEnvelope = (
  cyclePhase: number,
  targetPhase: number,
): number => {
  let delta = (cyclePhase - targetPhase) % 1;
  if (delta < 0) delta += 1;
  // Fast rise (0..0.025), sharp bright peak, exponential-like decay over 0.15 cycle
  if (delta < 0.025) return smoothstep(0, 0.025, delta);
  if (delta < 0.18) {
    const decay = (delta - 0.025) / 0.155;
    return (1 - decay) * (1 - decay);
  }
  return 0.05;
};

const shiftAlongAndAcross = (
  origin: Coordinate2D,
  dirX: number,
  dirY: number,
  lonMeters: number,
  alongMeters: number,
  acrossMeters: number,
): Coordinate2D => {
  const perpX = -dirY;
  const perpY = dirX;
  const dx = dirX * alongMeters + perpX * acrossMeters;
  const dy = dirY * alongMeters + perpY * acrossMeters;
  return [
    origin[0] + dx / lonMeters,
    origin[1] + dy / METERS_PER_DEGREE_LAT,
  ];
};

const matchEndMeta = (runway: Record<string, any>, coord: Coordinate2D) => {
  const runwayEnds = Array.isArray(runway?.ends) ? runway.ends : [];
  if (!runwayEnds.length) return null;
  let best = runwayEnds[0];
  let bestDist = Infinity;
  for (const candidate of runwayEnds) {
    if (!Number.isFinite(candidate?.lat) || !Number.isFinite(candidate?.lon)) continue;
    const d = (candidate.lon - coord[0]) ** 2 + (candidate.lat - coord[1]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = candidate;
    }
  }
  return best;
};

const appendRunwayLighting = (
  runway: Record<string, any>,
  options: {
    activeRunways?: ActiveRunwayAnalysis | null;
    nearby: boolean;
  },
  ribbons: RunwayRibbonSegment[],
  lamps: RunwayLampFixture[],
): boolean => {
  if (runway?.lighted === false) return false;
  const coordinates = runway?.centerline?.geometry?.coordinates || [];
  const start = coordinates[0];
  const end = coordinates.at?.(-1) ?? coordinates[coordinates.length - 1];
  if (!isCoordinate2D(start) || !isCoordinate2D(end)) return false;

  const vector = runwayVectorFromCoordinates(start, end);
  if (!vector || vector.length < 150) return false;

  const { activeRunways, nearby } = options;
  const hasActiveFilter = Boolean(
    !nearby && activeRunways && activeRunways.activeRunwayIds.size > 0,
  );
  const isActiveRunway =
    !hasActiveFilter || activeRunways!.activeRunwayIds.has(String(runway?.id ?? ""));
  const inactive = !isActiveRunway;

  const widthMeters = runwayWidthMeters(runway);
  const halfWidth = widthMeters / 2;
  const midLat = (start[1] + end[1]) / 2;
  const cautionFraction = Math.min(
    CAUTION_FRACTION,
    CAUTION_MAX_METERS / vector.length,
    0.45,
  );

  const pushLamp = (
    coord: Coordinate2D,
    color: RunwayLampColor,
    role: RunwayLampRole,
    intensity: number,
    sizeScale: number,
    minEdgeGapPx: number,
    fullEdgeGapPx: number,
    strobePhase: number | null = null,
  ) => {
    lamps.push({
      lat: coord[1],
      lon: coord[0],
      color,
      role,
      intensity,
      sizeScale,
      widthMeters,
      minEdgeGapPx,
      fullEdgeGapPx,
      strobePhase,
      inactive,
      nearby,
    });
  };

  // 1. HIRL Runway Edge Lights (both sides, ICAO 60m spacing: white middle + amber caution ends)
  const edgeCount = Math.max(4, Math.min(84, Math.round(vector.length / EDGE_LAMP_SPACING_METERS)));
  for (let i = 1; i < edgeCount; i += 1) {
    const progress = i / edgeCount;
    const isCaution = progress <= cautionFraction || progress >= 1 - cautionFraction;
    const center = lineCoordinateAtProgress(start, end, progress);
    for (const side of [-1, 1]) {
      const coord = offsetCoordinate(center, vector, halfWidth * side);
      pushLamp(
        coord,
        isCaution ? "amber" : "white",
        isCaution ? "edge-caution" : "edge",
        isCaution ? 0.84 : 0.74,
        isCaution ? 0.96 : 0.92,
        nearby ? 5.0 : 2.8,
        nearby ? 9.5 : 7.2,
      );
    }
  }

  // 2. Runway Centerline Lights (focal runways only, subtler warm-white every ~45m)
  if (!nearby) {
    const centerCount = Math.max(
      4,
      Math.min(96, Math.round(vector.length / CENTERLINE_LAMP_SPACING_METERS)),
    );
    for (let i = 1; i < centerCount; i += 1) {
      const progress = i / centerCount;
      const coord = lineCoordinateAtProgress(start, end, progress);
      pushLamp(coord, "white", "centerline", 0.54, 0.76, 5.2, 10.0);
    }
  }

  // 3. Runway Threshold Bars (Green), Stop-End Bars (Red), ALS + Rabbit Strobes, REIL & PAPI
  const activeArrivalAxes: ActiveArrivalAxis[] = [];
  let hasStrobes = false;

  const endpoints: Array<{ coord: Coordinate2D; outDirX: number; outDirY: number }> = [
    { coord: start, outDirX: -vector.x, outDirY: -vector.y },
    { coord: end, outDirX: vector.x, outDirY: vector.y },
  ];

  for (const ep of endpoints) {
    const matchedEnd = matchEndMeta(runway, ep.coord);
    const endKey = matchedEnd ? runwayEndKey(runway?.id, matchedEnd.ident) : "";
    const isActiveEnd =
      !nearby &&
      (!hasActiveFilter || (Boolean(endKey) && activeRunways!.activeEndKeys.has(endKey)));
    const endActivity = !nearby && endKey ? activeRunways?.endsByKey?.[endKey] : null;
    const isArrivalEnd = isActiveEnd && endActivity?.role !== "departure";

    // Threshold / end bar lamps across runway width
    if (nearby) {
      for (const frac of [-0.85, 0, 0.85]) {
        const coord = shiftAlongAndAcross(
          ep.coord,
          ep.outDirX,
          ep.outDirY,
          vector.lonMeters,
          0,
          halfWidth * frac,
        );
        pushLamp(coord, "green", "threshold", 0.72, 0.9, 4.0, 8.5);
      }
      continue;
    }

    if (inactive) {
      for (const frac of [-0.9, -0.3, 0.3, 0.9]) {
        const coord = shiftAlongAndAcross(
          ep.coord,
          ep.outDirX,
          ep.outDirY,
          vector.lonMeters,
          0,
          halfWidth * frac,
        );
        pushLamp(coord, "white", "endbar", 0.55, 0.88, 2.5, 6.5);
      }
      continue;
    }

    if (isActiveEnd) {
      // Dense emerald green threshold bar (7 lamps across runway width)
      for (let t = -3; t <= 3; t += 1) {
        const coord = shiftAlongAndAcross(
          ep.coord,
          ep.outDirX,
          ep.outDirY,
          vector.lonMeters,
          0,
          (t / 3) * halfWidth,
        );
        pushLamp(coord, "green", "threshold", 0.78, 0.96, 1.8, 5.2);
      }

      // ALS Approach Lighting System, sequenced "rabbit" strobes, REIL & PAPI
      // belong strictly on active arrival ends (not departure-only runway ends).
      if (isArrivalEnd) {
        const alsTip = shiftAlongAndAcross(
          ep.coord,
          ep.outDirX,
          ep.outDirY,
          vector.lonMeters,
          ALS_LENGTH_METERS,
          0,
        );
        activeArrivalAxes.push({
          lat: ep.coord[1],
          lon: ep.coord[0],
          alsEndLat: alsTip[1],
          alsEndLon: alsTip[0],
        });

        // ALS Approach Lighting System (720m lead-in barlets + 300m decision crossbar)
        const stations = Math.floor(ALS_LENGTH_METERS / ALS_STATION_STEP_METERS);
        for (let s = 1; s <= stations; s += 1) {
          const dist = s * ALS_STATION_STEP_METERS;
          const centerCoord = shiftAlongAndAcross(
            ep.coord,
            ep.outDirX,
            ep.outDirY,
            vector.lonMeters,
            dist,
            0,
          );
          const fadeOut = 1 - (s - 1) * 0.04;
          pushLamp(centerCoord, "white", "als", 0.82 * fadeOut, 0.96, 2.4, 6.4);

          // Mini 3-lamp approach barlet shoulders at close zoom
          for (const side of [-1, 1]) {
            const shoulder = shiftAlongAndAcross(
              ep.coord,
              ep.outDirX,
              ep.outDirY,
              vector.lonMeters,
              dist,
              side * 9,
            );
            pushLamp(shoulder, "white", "als", 0.68 * fadeOut, 0.78, 6.5, 11.0);
          }
        }

        // Iconic 300m Decision Bar (wide 7-lamp horizontal white crossbar)
        for (const offset of [-30, -20, -10, 10, 20, 30]) {
          const coord = shiftAlongAndAcross(
            ep.coord,
            ep.outDirX,
            ep.outDirY,
            vector.lonMeters,
            ALS_DECISION_BAR_METERS,
            offset,
          );
          pushLamp(coord, "white", "als-crossbar", 0.88, 0.86, 4.2, 8.8);
        }

        // Sequenced Flashing Approach Lights ("The Rabbit" racing inward toward threshold)
        const rabbitDists = [720, 630, 540, 450, 360, 270];
        rabbitDists.forEach((dist, idx) => {
          const coord = shiftAlongAndAcross(
            ep.coord,
            ep.outDirX,
            ep.outDirY,
            vector.lonMeters,
            dist,
            0,
          );
          pushLamp(coord, "strobe", "als-rabbit", 1.0, 1.38, 2.2, 5.5, idx * 0.13);
        });

        // Synchronized outboard REIL strobes (flash right after the rabbit reaches threshold)
        const reilOffset = halfWidth + REIL_OUTBOARD_METERS;
        for (const side of [-1, 1]) {
          const coord = shiftAlongAndAcross(
            ep.coord,
            ep.outDirX,
            ep.outDirY,
            vector.lonMeters,
            0,
            side * reilOffset,
          );
          pushLamp(coord, "strobe", "reil", 0.96, 1.3, 2.6, 6.0, 0.82);
        }
        hasStrobes = true;

        // PAPI (4-lamp glideslope bar: 2 white outer + 2 red inner, left of touchdown zone)
        if (vector.length >= 900) {
          for (let p = 0; p < 4; p += 1) {
            const isRed = p < 2; // inner 2 red, outer 2 white ("two white, two red = on slope")
            const coord = shiftAlongAndAcross(
              ep.coord,
              ep.outDirX,
              ep.outDirY,
              vector.lonMeters,
              -PAPI_PAST_THRESHOLD_METERS,
              halfWidth + PAPI_BASE_OUTBOARD_METERS + p * PAPI_LAMP_STEP_METERS,
            );
            pushLamp(
              coord,
              isRed ? "red" : "white",
              isRed ? "papi-red" : "papi-white",
              0.92,
              0.84,
              7.2,
              11.5,
            );
          }
        }
      }
    } else {
      // Rollout / stop-end ruby red bar (5 lamps across runway width)
      for (let t = -2; t <= 2; t += 1) {
        const coord = shiftAlongAndAcross(
          ep.coord,
          ep.outDirX,
          ep.outDirY,
          vector.lonMeters,
          0,
          (t / 2) * halfWidth,
        );
        pushLamp(coord, "red", "endbar", 0.94, 1.0, 2.2, 5.8);
      }
    }
  }

  ribbons.push({
    startLat: start[1],
    startLon: start[0],
    endLat: end[1],
    endLon: end[0],
    midLat,
    widthMeters,
    lengthMeters: vector.length,
    activeArrivalAxes,
    inactive,
    nearby,
  });

  return hasStrobes;
};

const sampleTaxiwayPaths = (
  surfaceFeatures: Record<string, any> | null | undefined,
): TaxiwayLightPath[] => {
  const features = Array.isArray(surfaceFeatures?.features) ? surfaceFeatures.features : [];
  const paths: TaxiwayLightPath[] = [];

  for (const feature of features) {
    const kind = String(feature?.properties?.kind || "");
    if (kind !== "taxiway" && kind !== "taxilane") continue;
    const geom = feature?.geometry;
    if (!geom) continue;
    const lines: number[][][] =
      geom.type === "LineString"
        ? [geom.coordinates]
        : geom.type === "MultiLineString"
          ? geom.coordinates
          : [];

    for (const rawLine of lines) {
      if (!Array.isArray(rawLine) || rawLine.length < 2) continue;
      const points: Array<{ lat: number; lon: number }> = [];
      for (const c of rawLine) {
        if (isCoordinate2D(c)) points.push({ lat: c[1], lon: c[0] });
      }
      if (points.length < 2) continue;

      const centerlineLamps: Array<{ lat: number; lon: number }> = [];
      let carryMeters = TAXIWAY_LAMP_SPACING_METERS * 0.5;
      for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1];
        const b = points[i];
        const lonMeters = METERS_PER_DEGREE_LAT * Math.cos((((a.lat + b.lat) * 0.5) * Math.PI) / 180);
        const segLen = Math.hypot((b.lon - a.lon) * lonMeters, (b.lat - a.lat) * METERS_PER_DEGREE_LAT);
        if (!Number.isFinite(segLen) || segLen < 1) continue;

        let cursor = carryMeters;
        while (cursor <= segLen) {
          const t = cursor / segLen;
          centerlineLamps.push({
            lat: a.lat + (b.lat - a.lat) * t,
            lon: a.lon + (b.lon - a.lon) * t,
          });
          cursor += TAXIWAY_LAMP_SPACING_METERS;
        }
        carryMeters = cursor - segLen;
      }

      paths.push({
        points,
        kind: kind as "taxiway" | "taxilane",
        centerlineLamps,
      });
    }
  }

  return paths;
};

export function buildRunwayLightingScene({
  runwayMap = null,
  surfaceMap = null,
  nearbyAirports = [],
  activeRunways = null,
}: {
  runwayMap?: Record<string, any> | null;
  surfaceMap?: Record<string, any> | null;
  nearbyAirports?: ReadonlyArray<Record<string, any>>;
  activeRunways?: ActiveRunwayAnalysis | null;
}): RunwayLightingScene {
  const ribbons: RunwayRibbonSegment[] = [];
  const lamps: RunwayLampFixture[] = [];
  let hasAnimatedStrobes = false;

  const focalRunwayMap =
    (surfaceMap ? buildRunwayMapFromSurfaceMap(surfaceMap, runwayMap ?? {}) : null) ||
    runwayMap;
  const focalIcao = String(focalRunwayMap?.airport || runwayMap?.airport || "").toUpperCase();
  const focalRunways = Array.isArray(focalRunwayMap?.runways) ? focalRunwayMap.runways : [];

  for (const runway of focalRunways) {
    if (
      appendRunwayLighting(
        runway,
        { activeRunways, nearby: false },
        ribbons,
        lamps,
      )
    ) {
      hasAnimatedStrobes = true;
    }
  }

  // Cohesive unified lighting for nearby airports' runways as well
  for (const airport of nearbyAirports || []) {
    const icao = String(airport?.icao || airport?.runwayMap?.airport || "").toUpperCase();
    if (focalIcao && icao === focalIcao) continue;
    const nearbyRunways = Array.isArray(airport?.runwayMap?.runways)
      ? airport.runwayMap.runways
      : [];
    for (const runway of nearbyRunways) {
      appendRunwayLighting(
        runway,
        { activeRunways: null, nearby: true },
        ribbons,
        lamps,
      );
    }
  }

  const surfaceFeatures = surfaceMap
    ? buildRenderableAirportSurfaceFeatureCollection(surfaceMap, runwayMap ?? {})
    : null;
  const taxiways = sampleTaxiwayPaths(surfaceFeatures);

  return {
    ribbons,
    lamps,
    taxiways,
    hasAnimatedStrobes,
  };
}
