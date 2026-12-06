// Cheap, crisp-line runway ground lighting (night).
//
// Replaces the old FAA per-point light field (thousands of circleMarkers). The
// visual trick — taken from the design reference (kbos-lighting-cheap.html) — is
// that "edge lights" are a single DASHED line, not a row of point markers. So
// this model emits a handful of GeoJSON LineStrings (+ a few REIL points) per
// runway; the renderer styles them by `role`. No per-point markers, no glow, no
// blur. Everything derives from runway centerline + width + ends.
//
// Roles:
//   "edge"          white dashed runway edge (the middle ~60%)
//   "edge-caution"  amber dashed edge (the last ~20% at BOTH ends)
//   "centerline"    faint white dashed centerline
//   "endbar"        crisp white transverse bar at each physical end
//   "reil"          a flashing white point pair outboard of each end

import {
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

// Last ~20% of the runway at each end is the amber caution zone, capped so very
// long runways still keep a dominant white middle.
const CAUTION_FRACTION = 0.2;
const CAUTION_MAX_METERS = 600;
// REIL strobes sit just outboard of the runway edge.
const REIL_OUTBOARD_METERS = 12;

const isCoordinate2D = (value: unknown): value is Coordinate2D =>
  Array.isArray(value) &&
  value.length === 2 &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1]);

type RunwayLightProperties = {
  runwayId: unknown;
  widthMeters: number;
  lat: number;
  inactive?: boolean;
};

const lineFeature = (
  coordinates: Coordinate2D[],
  role: string,
  runway: RunwayLightProperties,
) => ({
  type: "Feature" as const,
  geometry: { type: "LineString" as const, coordinates },
  properties: { role, ...runway },
});

const pointFeature = (
  coordinate: Coordinate2D,
  role: string,
  runway: RunwayLightProperties,
) => ({
  type: "Feature" as const,
  geometry: { type: "Point" as const, coordinates: coordinate },
  properties: { role, ...runway },
});

// A straight runway edge offset to one side, split by arc length into
// amber / white / amber so the caution zones read at both ends regardless of the
// active landing direction (direction-neutral; a future METAR/ATIS enhancement
// can color the live approach end).
const edgeSegmentsForSide = (
  start: Coordinate2D,
  end: Coordinate2D,
  vector: { x: number; y: number; lonMeters: number },
  halfWidthMeters: number,
  side: number,
  cautionFraction: number,
  runway: RunwayLightProperties,
) => {
  const at = (progress: number) =>
    offsetCoordinate(
      lineCoordinateAtProgress(start, end, progress),
      vector,
      halfWidthMeters * side,
    );
  const near = cautionFraction;
  const far = 1 - cautionFraction;
  return [
    lineFeature([at(0), at(near)], "edge-caution", runway),
    lineFeature([at(near), at(far)], "edge", runway),
    lineFeature([at(far), at(1)], "edge-caution", runway),
  ];
};

const runwayLightingFeatures = (
  runway: Record<string, any>,
  activeRunways?: ActiveRunwayAnalysis | null,
) => {
  if (runway?.lighted === false) return [];
  const coordinates = runway?.centerline?.geometry?.coordinates || [];
  const start = coordinates[0];
  const end = coordinates.at?.(-1) ?? coordinates[coordinates.length - 1];
  if (!isCoordinate2D(start) || !isCoordinate2D(end)) return [];

  const vector = runwayVectorFromCoordinates(start, end);
  if (!vector) return [];

  const hasActiveFilter = Boolean(
    activeRunways && activeRunways.activeRunwayIds.size > 0,
  );
  const isActiveRunway =
    !hasActiveFilter || activeRunways!.activeRunwayIds.has(String(runway?.id ?? ""));

  const halfWidth = runwayWidthMeters(runway) / 2;
  const cautionFraction = Math.min(
    CAUTION_FRACTION,
    CAUTION_MAX_METERS / vector.length,
    0.45,
  );
  const lightProperties: RunwayLightProperties = {
    runwayId: runway?.id,
    widthMeters: halfWidth * 2,
    lat: (start[1] + end[1]) / 2,
    inactive: !isActiveRunway,
  };
  const features: Record<string, any>[] = [];

  // Two dashed edges (white middle + amber ends).
  for (const side of [-1, 1]) {
    features.push(
      ...edgeSegmentsForSide(
        start,
        end,
        vector,
        halfWidth,
        side,
        cautionFraction,
        lightProperties,
      ),
    );
  }

  // Faint dashed centerline.
  features.push(lineFeature([start, end], "centerline", lightProperties));

  // Match each physical end to its runway end ident so active landing thresholds
  // get bright green threshold bars + flashing REIL strobes, while the rollout
  // end gets a red stop-end bar, and inactive runways stay softly dimmed.
  const runwayEnds = Array.isArray(runway?.ends) ? runway.ends : [];
  const endMetaFor = (coord: Coordinate2D) => {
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

  for (const endpoint of [start, end]) {
    const matchedEnd = endMetaFor(endpoint);
    const endKey = matchedEnd ? runwayEndKey(runway?.id, matchedEnd.ident) : "";
    const isActiveEnd =
      !hasActiveFilter || (Boolean(endKey) && activeRunways!.activeEndKeys.has(endKey));
    const barRole = !isActiveRunway
      ? "endbar-standby"
      : isActiveEnd
        ? "endbar"
        : "endbar-stop";

    features.push(
      lineFeature(
        [
          offsetCoordinate(endpoint, vector, halfWidth),
          offsetCoordinate(endpoint, vector, -halfWidth),
        ],
        barRole,
        lightProperties,
      ),
    );

    if (isActiveRunway && isActiveEnd) {
      const reilOffset = halfWidth + REIL_OUTBOARD_METERS;
      features.push(
        pointFeature(offsetCoordinate(endpoint, vector, reilOffset), "reil", lightProperties),
        pointFeature(offsetCoordinate(endpoint, vector, -reilOffset), "reil", lightProperties),
      );
    }
  }

  return features;
};

// Build the runway night-lighting FeatureCollection (LineStrings + REIL points)
// from a runway map. Taxiway lighting is rendered separately from OSM surface
// geometry in the layer component.
export const buildRunwayGroundLightingCollection = (
  runwayMap: Record<string, any> | null | undefined,
  activeRunways?: ActiveRunwayAnalysis | null,
) => {
  const runways = Array.isArray(runwayMap?.runways) ? runwayMap.runways : [];
  const features = runways.flatMap((runway: Record<string, any>) =>
    runwayLightingFeatures(runway, activeRunways),
  );
  return { type: "FeatureCollection" as const, features };
};

// Light sizes are pixels but runway width is meters, so a fixed style merges
// the two edge rows into beads once the runway is only a few pixels wide.
// Everything scales with the on-screen edge gap and reaches full size when the
// edges are FULL_DETAIL_EDGE_GAP_PX apart.
const EARTH_CIRCUMFERENCE_METERS = 40_075_016.686;
const FULL_DETAIL_EDGE_GAP_PX = 10;
const MIN_LIGHT_SCALE = 0.35;
const MIN_DASH_SCALE = 0.6;
const HALO_WIDTH_FACTOR = 3.1;
const MAX_HALO_EDGE_GAP_FRACTION = 0.7;

const metersPerPixelAt = (lat: number, zoom: number) =>
  (EARTH_CIRCUMFERENCE_METERS * Math.cos((lat * Math.PI) / 180)) /
  (256 * 2 ** zoom);

export const runwayEdgeGapPx = (
  properties: Record<string, any> | null | undefined,
  zoom: number,
) => {
  const widthMeters = Number(properties?.widthMeters);
  const lat = Number(properties?.lat);
  if (!Number.isFinite(widthMeters) || !Number.isFinite(lat) || !Number.isFinite(zoom)) {
    return FULL_DETAIL_EDGE_GAP_PX;
  }
  return widthMeters / metersPerPixelAt(lat, zoom);
};

const lightScaleForEdgeGap = (edgeGapPx: number) =>
  clamp(edgeGapPx / FULL_DETAIL_EDGE_GAP_PX, MIN_LIGHT_SCALE, 1);

type RunwayLightRoleStyle = {
  color: string;
  weight: number;
  minWeight: number;
  opacity: number;
  haloOpacity: number;
  dash?: [number, number];
  lineCap: "round" | "butt";
};

const RUNWAY_LIGHT_ROLE_STYLE: Record<string, RunwayLightRoleStyle> = {
  edge: {
    color: "var(--atc-runway-light-white)",
    weight: 2,
    minWeight: 1,
    opacity: 0.95,
    haloOpacity: 0.28,
    dash: [1, 7],
    lineCap: "round",
  },
  "edge-caution": {
    color: "var(--atc-runway-light-amber)",
    weight: 2,
    minWeight: 1,
    opacity: 0.97,
    haloOpacity: 0.28,
    dash: [1, 7],
    lineCap: "round",
  },
  centerline: {
    color: "var(--atc-runway-light-white)",
    weight: 1.1,
    minWeight: 0.7,
    opacity: 0.55,
    haloOpacity: 0.16,
    dash: [3, 6],
    lineCap: "butt",
  },
  endbar: {
    color: "var(--atc-runway-light-green)",
    weight: 2.8,
    minWeight: 1.3,
    opacity: 0.98,
    haloOpacity: 0.34,
    lineCap: "round",
  },
  "endbar-stop": {
    color: "var(--atc-runway-light-red)",
    weight: 2.5,
    minWeight: 1.2,
    opacity: 0.94,
    haloOpacity: 0.28,
    lineCap: "round",
  },
  "endbar-standby": {
    color: "var(--atc-runway-light-white)",
    weight: 1.6,
    minWeight: 0.8,
    opacity: 0.35,
    haloOpacity: 0.08,
    lineCap: "round",
  },
};

const STANDBY_LIGHT_OPACITY_SCALE = 0.22;

const REIL_RADIUS_PX = 1.8;
const MIN_REIL_RADIUS_PX = 1;

const roundPx = (value: number) => Math.round(value * 100) / 100;

// A flat halo only reads as glow while its fringe is a few device pixels; at
// 2x/3x the 1x width turns into hard-edged disks that touch into a bead chain.
const devicePixelScale = (devicePixelRatio: number) =>
  Math.max(Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1, 1);

export const runwayLightLineStyle = (
  role: unknown,
  edgeGapPx: number,
  pass: "halo" | "core",
  devicePixelRatio = 1,
  inactive = false,
) => {
  const base = RUNWAY_LIGHT_ROLE_STYLE[String(role)] || RUNWAY_LIGHT_ROLE_STYLE.edge;
  const scale = lightScaleForEdgeGap(edgeGapPx);
  const coreWeight = Math.max(base.weight * scale, base.minWeight);
  const haloWeightAt1x = Math.max(
    Math.min(coreWeight * HALO_WIDTH_FACTOR, edgeGapPx * MAX_HALO_EDGE_GAP_FRACTION),
    coreWeight,
  );
  const haloWeight =
    coreWeight + (haloWeightAt1x - coreWeight) / devicePixelScale(devicePixelRatio);
  const dashScale = Math.max(scale, MIN_DASH_SCALE);
  const halo = pass === "halo";
  const opacityScale = inactive ? STANDBY_LIGHT_OPACITY_SCALE : 1;
  return {
    fill: false,
    color: base.color,
    weight: roundPx(halo ? haloWeight : coreWeight),
    opacity: roundPx((halo ? base.haloOpacity : base.opacity) * opacityScale),
    dashArray: base.dash
      ? base.dash.map((part) => roundPx(part * dashScale)).join(" ")
      : undefined,
    lineCap: halo ? "round" : base.lineCap,
    lineJoin: "round",
  };
};

export const runwayReilRadius = (edgeGapPx: number) =>
  roundPx(Math.max(REIL_RADIUS_PX * lightScaleForEdgeGap(edgeGapPx), MIN_REIL_RADIUS_PX));
