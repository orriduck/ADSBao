import { RUNWAY_APPROACH_BEAM_CONFIG } from "@/config/airportMap";
import { ZOOM_APPROACH } from "@/utils/airportMapDisplay";
import { clamp } from "@/utils/math";
import { shouldShowRunwayEndLabelsForZoom } from "@/models/airport/airportMapZoomFeatures";

const METERS_PER_DEGREE_LATITUDE = 111_320;
const STATUTE_MILE_METERS = 1_609.344;
const FEET_TO_METERS = 0.3048;
const DEFAULT_RUNWAY_WIDTH_METERS = 45;
const MIN_RUNWAY_LIGHT_WIDTH_METERS = 18;
const MAX_RUNWAY_LIGHT_WIDTH_METERS = 80;
const RUNWAY_SEGMENT_JOIN_TOLERANCE_METERS = 45;
const INVALID_SURFACE_RUNWAY_IDS = new Set([
  "",
  "<NIL>",
  "NIL",
  "NULL",
  "UNDEFINED",
]);

const shouldShowRunwayEndLabels = shouldShowRunwayEndLabelsForZoom;

type RunwayAnnotationRecord = Record<string, any>;
export type Coordinate2D = [number, number];
type SurfaceRunwaySegment = {
  feature: RunwayAnnotationRecord;
  coordinates: Coordinate2D[];
  firstIndex: number;
  lengthMeters: number;
};
type SurfaceRunwayEntry = RunwayAnnotationRecord & {
  id: string;
  firstIndex: number;
  features: RunwayAnnotationRecord[];
  segments: SurfaceRunwaySegment[];
  lengthMeters: number;
};
type CanonicalSurfaceRunwayFeature = RunwayAnnotationRecord & {
  id: string;
  firstIndex: number;
  feature: {
    geometry: {
      type: string;
      coordinates: Coordinate2D[];
    };
    properties: RunwayAnnotationRecord;
  };
  features: RunwayAnnotationRecord[];
  segments: SurfaceRunwaySegment[];
  coordinates: Coordinate2D[];
  referenceRunway: RunwayAnnotationRecord | null;
  lengthMeters: number;
};

const metersPerDegreeLongitude = (latitude: number) =>
  METERS_PER_DEGREE_LATITUDE * Math.cos((latitude * Math.PI) / 180);

const interpolate = (from: number, to: number, progress: number) => from + (to - from) * progress;

const isCoordinate2D = (value: unknown): value is Coordinate2D =>
  Array.isArray(value) &&
  Number.isFinite(value[0]) &&
  Number.isFinite(value[1]);

const normalizedRunwayEndIdent = (value: unknown) => {
  const text = String(value || "").trim().toUpperCase();
  const match = text.match(/^0?([1-9]|[12]\d|3[0-6])([LRC]?)$/);
  if (!match) return text;
  return `${match[1].padStart(2, "0")}${match[2] || ""}`;
};

const normalizedSurfaceRunwayId = (value: unknown) => {
  const raw = String(value || "").trim().toUpperCase();
  const normalized = raw
    .split("/")
    .map((part) => normalizedRunwayEndIdent(part))
    .filter(Boolean)
    .join("/");
  if (INVALID_SURFACE_RUNWAY_IDS.has(normalized)) return null;
  return normalized || null;
};

const runwayIdFromEnds = (runway: RunwayAnnotationRecord) => {
  const ends = (runway?.ends || [])
    .map((end: RunwayAnnotationRecord) => normalizedRunwayEndIdent(end?.ident))
    .filter(Boolean);
  return ends.length >= 2 ? ends.slice(0, 2).join("/") : "";
};

const normalizedRunwayMapById = (runwayMap: RunwayAnnotationRecord) => {
  const byId = new Map<string, RunwayAnnotationRecord>();
  for (const runway of runwayMap?.runways || []) {
    const id = normalizedSurfaceRunwayId(runway?.id) || runwayIdFromEnds(runway);
    if (!id || byId.has(id)) continue;
    byId.set(id, runway);
  }
  return byId;
};

const metersBetweenCoordinates = (left: Coordinate2D, right: Coordinate2D) => {
  const lonMeters = metersPerDegreeLongitude((left[1] + right[1]) / 2);
  const dx = (right[0] - left[0]) * lonMeters;
  const dy = (right[1] - left[1]) * METERS_PER_DEGREE_LATITUDE;
  return Math.hypot(dx, dy);
};

const runwaySurfaceId = (feature: RunwayAnnotationRecord, _index: number) => {
  const properties = feature?.properties || {};
  for (const value of [properties.ref, properties.name]) {
    if (value == null) continue;
    const text = String(value).trim();
    if (!text) continue;
    const rawId = normalizedSurfaceRunwayId(text);
    if (rawId) return rawId;
  }

  return null;
};

const lineLengthMeters = (coordinates: Coordinate2D[]) =>
  coordinates.reduce((total, coordinate, index) => {
    if (index === 0) return total;
    const previous = coordinates[index - 1];
    const lonMeters = metersPerDegreeLongitude((previous[1] + coordinate[1]) / 2);
    const dx = (coordinate[0] - previous[0]) * lonMeters;
    const dy = (coordinate[1] - previous[1]) * METERS_PER_DEGREE_LATITUDE;
    return total + Math.hypot(dx, dy);
  }, 0);

const closestSegmentEndpointDistance = (
  left: SurfaceRunwaySegment,
  right: SurfaceRunwaySegment,
) => {
  const leftStart = left.coordinates[0];
  const leftEnd = left.coordinates.at(-1);
  const rightStart = right.coordinates[0];
  const rightEnd = right.coordinates.at(-1);
  if (!leftStart || !leftEnd || !rightStart || !rightEnd) return Infinity;

  return Math.min(
    metersBetweenCoordinates(leftStart, rightStart),
    metersBetweenCoordinates(leftStart, rightEnd),
    metersBetweenCoordinates(leftEnd, rightStart),
    metersBetweenCoordinates(leftEnd, rightEnd),
  );
};

const addSegmentToRunwayEntry = (
  entry: SurfaceRunwayEntry,
  segment: SurfaceRunwaySegment,
) => {
  entry.features.push(segment.feature);
  entry.segments.push(segment);
  entry.firstIndex = Math.min(entry.firstIndex, segment.firstIndex);
  entry.lengthMeters += segment.lengthMeters;
};

const attachNearbyUnlabeledRunwaySegments = (
  byRunwayId: Map<string, SurfaceRunwayEntry>,
  orphanSegments: SurfaceRunwaySegment[],
) => {
  const remaining = [...orphanSegments];

  while (remaining.length) {
    let best:
      | {
          orphanIndex: number;
          entry: SurfaceRunwayEntry;
          distance: number;
        }
      | null = null;

    for (let orphanIndex = 0; orphanIndex < remaining.length; orphanIndex += 1) {
      const orphan = remaining[orphanIndex];
      for (const entry of byRunwayId.values()) {
        for (const segment of entry.segments) {
          const distance = closestSegmentEndpointDistance(orphan, segment);
          if (!best || distance < best.distance) {
            best = { orphanIndex, entry, distance };
          }
        }
      }
    }

    if (!best || best.distance > RUNWAY_SEGMENT_JOIN_TOLERANCE_METERS) break;
    const [orphan] = remaining.splice(best.orphanIndex, 1);
    addSegmentToRunwayEntry(best.entry, orphan);
  }
};

const mergeRunwaySegments = (
  segments: { coordinates: Coordinate2D[]; firstIndex: number }[],
) => {
  const remaining = [...segments].sort((left, right) => left.firstIndex - right.firstIndex);
  const first = remaining.shift();
  if (!first) return [];
  const chain = [...first.coordinates];

  while (remaining.length) {
    const chainStart = chain[0];
    const chainEnd = chain.at(-1);
    if (!chainStart || !chainEnd) break;

    let best:
      | {
          index: number;
          distance: number;
          mode: "append" | "append-reverse" | "prepend" | "prepend-reverse";
        }
      | null = null;

    for (let index = 0; index < remaining.length; index += 1) {
      const segment = remaining[index];
      const start = segment.coordinates[0];
      const end = segment.coordinates.at(-1);
      if (!start || !end) continue;
      const candidates = [
        {
          mode: "append" as const,
          distance: metersBetweenCoordinates(chainEnd, start),
        },
        {
          mode: "append-reverse" as const,
          distance: metersBetweenCoordinates(chainEnd, end),
        },
        {
          mode: "prepend" as const,
          distance: metersBetweenCoordinates(chainStart, end),
        },
        {
          mode: "prepend-reverse" as const,
          distance: metersBetweenCoordinates(chainStart, start),
        },
      ];
      for (const candidate of candidates) {
        if (!best || candidate.distance < best.distance) {
          best = { index, ...candidate };
        }
      }
    }

    if (!best || best.distance > RUNWAY_SEGMENT_JOIN_TOLERANCE_METERS) break;

    const [segment] = remaining.splice(best.index, 1);
    if (best.mode === "append") {
      chain.push(...segment.coordinates.slice(1));
    } else if (best.mode === "append-reverse") {
      chain.push(...segment.coordinates.slice(0, -1).reverse());
    } else if (best.mode === "prepend") {
      chain.unshift(...segment.coordinates.slice(0, -1));
    } else {
      chain.unshift(...segment.coordinates.slice(1).reverse());
    }
  }

  return chain;
};

const orientedSurfaceRunwayCoordinates = (
  coordinates: Coordinate2D[],
  referenceRunway: RunwayAnnotationRecord | null,
) => {
  if (coordinates.length < 2) return coordinates;
  const start = coordinates[0];
  const end = coordinates.at(-1);
  const referenceEnds = (referenceRunway?.ends || []).filter(
    (item: RunwayAnnotationRecord) => Number.isFinite(item?.lat) && Number.isFinite(item?.lon),
  );
  if (!start || !end || referenceEnds.length < 2) return coordinates;

  const referenceStart: Coordinate2D = [referenceEnds[0].lon, referenceEnds[0].lat];
  const referenceEnd: Coordinate2D = [referenceEnds[1].lon, referenceEnds[1].lat];
  const forwardCost =
    metersBetweenCoordinates(start, referenceStart) +
    metersBetweenCoordinates(end, referenceEnd);
  const reverseCost =
    metersBetweenCoordinates(end, referenceStart) +
    metersBetweenCoordinates(start, referenceEnd);

  return reverseCost < forwardCost ? [...coordinates].reverse() : coordinates;
};

const mergedRunwayFeatureId = (id: string) =>
  `osm-runway-${id.replace(/[^A-Z0-9]+/g, "-")}`;

const canonicalSurfaceRunwayFeatures = (
  surfaceMap: RunwayAnnotationRecord,
  referenceRunwayMap: RunwayAnnotationRecord | null = null,
) => {
  const sourceFeatures = surfaceMap?.features?.features;
  if (!Array.isArray(sourceFeatures)) return [];
  const referenceById = normalizedRunwayMapById(referenceRunwayMap ?? {});

  const byRunwayId = new Map<string, SurfaceRunwayEntry>();
  const orphanSegments: SurfaceRunwaySegment[] = [];
  sourceFeatures.forEach((feature, index) => {
    if (
      feature?.properties?.kind !== "runway" ||
      feature?.geometry?.type !== "LineString"
    ) {
      return;
    }

    const coordinates = (feature?.geometry?.coordinates || []).filter(isCoordinate2D);
    if (coordinates.length < 2) return;

    const lengthMeters = lineLengthMeters(coordinates);
    if (!Number.isFinite(lengthMeters) || lengthMeters <= 0) return;
    const segment = {
      feature,
      coordinates,
      firstIndex: index,
      lengthMeters,
    };

    const id = runwaySurfaceId(feature, index);
    if (!id) {
      orphanSegments.push(segment);
      return;
    }

    const existing = byRunwayId.get(id);
    if (existing) {
      addSegmentToRunwayEntry(existing, segment);
    } else {
      byRunwayId.set(id, {
        id,
        firstIndex: index,
        features: [feature],
        segments: [segment],
        lengthMeters,
      });
    }
  });

  attachNearbyUnlabeledRunwaySegments(byRunwayId, orphanSegments);

  return [...byRunwayId.values()]
    .map((entry) => {
      const mergedCoordinates = mergeRunwaySegments(entry.segments);
      if (mergedCoordinates.length < 2) return null;
      const referenceRunway = referenceById.get(entry.id) || null;
      const coordinates = orientedSurfaceRunwayCoordinates(
        mergedCoordinates,
        referenceRunway,
      );
      const representative = entry.features[0] || {};
      const properties = representative.properties || {};
      const feature = {
        ...representative,
        geometry: {
          type: "LineString",
          coordinates,
        },
        properties: {
          ...properties,
          id: mergedRunwayFeatureId(entry.id),
          kind: "runway",
          name: entry.id,
          ref: entry.id,
          sourceIds: entry.features
            .map((item: RunwayAnnotationRecord) => item?.properties?.id)
            .filter(Boolean),
        },
      };
      return {
        ...entry,
        feature,
        coordinates,
        referenceRunway,
        lengthMeters: lineLengthMeters(coordinates),
      };
    })
    .filter(
      (entry): entry is CanonicalSurfaceRunwayFeature => Boolean(entry),
    )
    .sort((left, right) => left.firstIndex - right.firstIndex);
};

export function buildRenderableAirportSurfaceFeatureCollection(
  surfaceMap: RunwayAnnotationRecord,
  referenceRunwayMap: RunwayAnnotationRecord | null = null,
) {
  const sourceFeatures = surfaceMap?.features?.features;
  if (!Array.isArray(sourceFeatures)) return null;

  const runwayFeatures = canonicalSurfaceRunwayFeatures(
    surfaceMap,
    referenceRunwayMap,
  ).map((entry) => entry.feature);
  const nonRunwayFeatures = sourceFeatures.filter(
    (feature) => feature?.properties?.kind !== "runway",
  );

  return {
    type: "FeatureCollection",
    features: [...nonRunwayFeatures, ...runwayFeatures],
  };
}

const runwayEndsFromSurfaceFeature = (
  runwayId: string,
  coordinates: Coordinate2D[],
  referenceRunway: RunwayAnnotationRecord | null = null,
) => {
  const start = coordinates[0];
  const end = coordinates.at(-1);
  if (!isCoordinate2D(start) || !isCoordinate2D(end)) return [];

  const referenceEnds = (referenceRunway?.ends || [])
    .map((item: RunwayAnnotationRecord) => normalizedRunwayEndIdent(item?.ident))
    .filter(Boolean);
  const [startIdent = runwayId, endIdent = runwayId] =
    referenceEnds.length >= 2
      ? referenceEnds
      : runwayId
          .split("/")
          .map((value) => value.trim())
          .filter(Boolean);

  return [
    { ident: startIdent, lon: start[0], lat: start[1] },
    { ident: endIdent, lon: end[0], lat: end[1] },
  ];
};

export function buildRunwayMapFromSurfaceMap(
  surfaceMap: RunwayAnnotationRecord,
  referenceRunwayMap: RunwayAnnotationRecord | null = null,
) {
  const runways = canonicalSurfaceRunwayFeatures(surfaceMap, referenceRunwayMap)
    .map(({ feature, id, coordinates, referenceRunway }) => {
      const ends = runwayEndsFromSurfaceFeature(id, coordinates, referenceRunway);
      if (ends.length < 2) return null;

      return {
        id,
        sourceId: feature?.properties?.id || "",
        widthFt: Number(feature?.properties?.widthFt),
        ends,
        centerline: {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates,
          },
          properties: {
            id,
            sourceId: feature?.properties?.id || "",
            source: surfaceMap?.source || "OpenStreetMap",
            ends: ends.map((end) => end.ident),
          },
        },
      };
    })
    .filter(Boolean);

  if (!runways.length) return null;

  return {
    airport: surfaceMap?.airport || "",
    source: surfaceMap?.source || "OpenStreetMap",
    sourceAttribution: surfaceMap?.sourceAttribution || "",
    runways,
  };
}

const runwayBeamProfileForZoom = (zoom: unknown) => {
  const numericZoom = Number.isFinite(Number(zoom)) ? Number(zoom) : ZOOM_APPROACH;
  const profiles = RUNWAY_APPROACH_BEAM_CONFIG.profiles.map((profile) => ({
    ...profile,
    distance: profile.distanceSm * STATUTE_MILE_METERS,
  }));

  if (numericZoom <= profiles[0].zoom) return profiles[0];
  const lastProfile = profiles[profiles.length - 1];
  if (numericZoom >= lastProfile.zoom) return lastProfile;

  const upperIndex = profiles.findIndex((profile) => numericZoom <= profile.zoom);
  const lower = profiles[upperIndex - 1];
  const upper = profiles[upperIndex];
  const progress = clamp(
    (numericZoom - lower.zoom) / (upper.zoom - lower.zoom),
    0,
    1,
  );

  return {
    zoom: numericZoom,
    distance: interpolate(lower.distance, upper.distance, progress),
    angle: interpolate(lower.angle, upper.angle, progress),
    nearDistance: interpolate(lower.nearDistance, upper.nearDistance, progress),
    nearAngle: interpolate(lower.nearAngle, upper.nearAngle, progress),
    nearWidth: interpolate(lower.nearWidth, upper.nearWidth, progress),
    opacity: interpolate(lower.opacity, upper.opacity, progress),
  };
};

const scaleRunwayBeamProfile = (profile: RunwayAnnotationRecord, distanceScale = 1) => ({
  ...profile,
  distance: profile.distance * distanceScale,
  nearDistance: profile.nearDistance * distanceScale,
  nearWidth: profile.nearWidth * distanceScale,
});

const runwayEndVector = (end: RunwayAnnotationRecord, oppositeEnd: RunwayAnnotationRecord) => {
  const lonMeters = metersPerDegreeLongitude(end.lat);
  const dx = (end.lon - oppositeEnd.lon) * lonMeters;
  const dy = (end.lat - oppositeEnd.lat) * METERS_PER_DEGREE_LATITUDE;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length <= 0) return null;

  return {
    x: dx / length,
    y: dy / length,
    lonMeters,
  };
};

const offsetPoint = ({ end, vector, distance, halfWidth, side }: RunwayAnnotationRecord): Coordinate2D => {
  const perpendicularX = -vector.y;
  const perpendicularY = vector.x;
  const x = vector.x * distance + perpendicularX * halfWidth * side;
  const y = vector.y * distance + perpendicularY * halfWidth * side;

  return [
    end.lon + x / vector.lonMeters,
    end.lat + y / METERS_PER_DEGREE_LATITUDE,
  ];
};

const coordinateFromVectorMeters = ({ end, vector, distance }: RunwayAnnotationRecord): Coordinate2D => [
  end.lon + (vector.x * distance) / vector.lonMeters,
  end.lat + (vector.y * distance) / METERS_PER_DEGREE_LATITUDE,
];

export const lineCoordinateAtProgress = (
  start: Coordinate2D,
  end: Coordinate2D,
  progress: number,
) => [
  start[0] + (end[0] - start[0]) * progress,
  start[1] + (end[1] - start[1]) * progress,
] as Coordinate2D;

export const runwayVectorFromCoordinates = (start: Coordinate2D, end: Coordinate2D) => {
  const lonMeters = metersPerDegreeLongitude((start[1] + end[1]) / 2);
  const dx = (end[0] - start[0]) * lonMeters;
  const dy = (end[1] - start[1]) * METERS_PER_DEGREE_LATITUDE;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length <= 0) return null;

  return {
    x: dx / length,
    y: dy / length,
    lonMeters,
    length,
  };
};

export const offsetCoordinate = (
  coordinate: Coordinate2D,
  vector: RunwayAnnotationRecord,
  lateralDistanceMeters: number,
) => {
  const perpendicularX = -vector.y;
  const perpendicularY = vector.x;
  return [
    coordinate[0] + (perpendicularX * lateralDistanceMeters) / vector.lonMeters,
    coordinate[1] + (perpendicularY * lateralDistanceMeters) / METERS_PER_DEGREE_LATITUDE,
  ] as Coordinate2D;
};

export const runwayWidthMeters = (runway: RunwayAnnotationRecord) => {
  const widthMeters = Number(runway?.widthFt) * FEET_TO_METERS;
  if (!Number.isFinite(widthMeters) || widthMeters <= 0) {
    return DEFAULT_RUNWAY_WIDTH_METERS;
  }
  return clamp(
    widthMeters,
    MIN_RUNWAY_LIGHT_WIDTH_METERS,
    MAX_RUNWAY_LIGHT_WIDTH_METERS,
  );
};

const rotateVector = (vector: RunwayAnnotationRecord, degrees: number) => {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);

  return {
    ...vector,
    x: vector.x * cos - vector.y * sin,
    y: vector.x * sin + vector.y * cos,
  };
};

const arcCoordinates = ({ end, vector, distance, halfAngle, reverse = false }: RunwayAnnotationRecord) => {
  const points: Coordinate2D[] = [];

  for (
    let index = 0;
    index <= RUNWAY_APPROACH_BEAM_CONFIG.arcSegments;
    index += 1
  ) {
    const progress = index / RUNWAY_APPROACH_BEAM_CONFIG.arcSegments;
    const angle = reverse
      ? halfAngle - progress * halfAngle * 2
      : -halfAngle + progress * halfAngle * 2;
    const rotated = rotateVector(vector, angle);
    points.push(coordinateFromVectorMeters({ end, vector: rotated, distance }));
  }

  return points;
};

const buildRunwayEndBeamFeature = (runway: RunwayAnnotationRecord, end: RunwayAnnotationRecord, oppositeEnd: RunwayAnnotationRecord, profile: RunwayAnnotationRecord) => {
  const vector = runwayEndVector(end, oppositeEnd);
  if (!vector) return null;

  const nearHalfWidth = Math.max(
    Math.tan(((profile.nearAngle / 2) * Math.PI) / 180) * profile.nearDistance,
    (profile.nearWidth || 0) / 2,
  );
  const nearArc = [
    offsetPoint({
      end,
      vector,
      distance: profile.nearDistance,
      halfWidth: nearHalfWidth,
      side: -1,
    }),
    offsetPoint({
      end,
      vector,
      distance: profile.nearDistance,
      halfWidth: nearHalfWidth,
      side: 1,
    }),
  ];
  const farArc = arcCoordinates({
    end,
    vector,
    distance: profile.distance,
    halfAngle: profile.angle / 2,
    reverse: true,
  });
  const ring = [...nearArc, ...farArc, nearArc[0]];

  return {
    type: "Feature",
    geometry: {
      type: "Polygon",
      coordinates: [ring],
    },
    properties: {
      runwayId: runway.id,
      runwayEnd: end.ident,
      beamDistanceMeters: profile.distance,
      beamAngleDegrees: profile.angle,
      beamOpacity: profile.opacity,
      gradientStart: coordinateFromVectorMeters({
        end,
        vector,
        distance: profile.nearDistance,
      }),
      gradientEnd: coordinateFromVectorMeters({
        end,
        vector,
        distance: profile.distance,
      }),
    },
  };
};

export function buildRunwayEndLabels(runwayMap: RunwayAnnotationRecord, { zoom }: RunwayAnnotationRecord = {}) {
  if (zoom != null && !shouldShowRunwayEndLabels(zoom)) return [];

  return (runwayMap?.runways || []).flatMap((runway) =>
    (runway.ends || [])
      .filter((end) => Number.isFinite(end.lat) && Number.isFinite(end.lon))
      .map((end) => ({
        key: `${runway.id}-${end.ident}`,
        runwayId: runway.id,
        ident: end.ident,
        lat: end.lat,
        lon: end.lon,
      })),
  );
}

import {
  runwayEndKey,
  type ActiveRunwayAnalysis,
} from "@/models/airport/activeRunwayModel";

function buildRunwayApproachBeamCollection(
  runwayMap: RunwayAnnotationRecord,
  { zoom, distanceScale = 1, activeRunways = null }: RunwayAnnotationRecord = {},
) {
  const profile = scaleRunwayBeamProfile(
    runwayBeamProfileForZoom(zoom),
    distanceScale,
  );
  const hasActiveFilter = Boolean(
    activeRunways && activeRunways.activeEndKeys?.size > 0,
  );

  return {
    type: "FeatureCollection",
    properties: {
      airport: runwayMap?.airport || "",
      source: runwayMap?.source || "Runway geometry",
      cycle: runwayMap?.cycle || "",
    },
    features: (runwayMap?.runways || []).flatMap((runway) => {
      const ends = (runway.ends || []).filter(
        (end) => Number.isFinite(end.lat) && Number.isFinite(end.lon),
      );
      if (ends.length < 2) return [];

      return ends
        .filter((end) =>
          !hasActiveFilter ||
          activeRunways.activeEndKeys.has(runwayEndKey(runway.id, end.ident)),
        )
        .map((end) => {
          const opp = ends[0] === end ? ends[1] : ends[0];
          return buildRunwayEndBeamFeature(runway, end, opp, profile);
        })
        .filter(Boolean);
    }),
  };
}

// Centerline-extension variant used on the light theme — a soft
// glowing wedge washed out on the bright basemap, so we draw a dashed
// extended centerline (chart convention) instead.
const buildRunwayEndApproachLineFeature = (runway: RunwayAnnotationRecord, end: RunwayAnnotationRecord, oppositeEnd: RunwayAnnotationRecord, profile: RunwayAnnotationRecord) => {
  const vector = runwayEndVector(end, oppositeEnd);
  if (!vector) return null;

  return {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates: [
        [end.lon, end.lat],
        coordinateFromVectorMeters({
          end,
          vector,
          distance: profile.distance,
        }),
      ],
    },
    properties: {
      runwayId: runway.id,
      runwayEnd: end.ident,
      beamDistanceMeters: profile.distance,
      beamOpacity: profile.opacity,
    },
  };
};

function buildRunwayApproachLineCollection(
  runwayMap: RunwayAnnotationRecord,
  { zoom, distanceScale = 1 }: RunwayAnnotationRecord = {},
) {
  const profile = scaleRunwayBeamProfile(
    runwayBeamProfileForZoom(zoom),
    distanceScale,
  );

  return {
    type: "FeatureCollection",
    properties: {
      airport: runwayMap?.airport || "",
      source: runwayMap?.source || "Runway geometry",
      cycle: runwayMap?.cycle || "",
    },
    features: (runwayMap?.runways || []).flatMap((runway) => {
      const ends = (runway.ends || []).filter(
        (end) => Number.isFinite(end.lat) && Number.isFinite(end.lon),
      );
      if (ends.length < 2) return [];

      return ends
        .map((end, index) =>
          buildRunwayEndApproachLineFeature(
            runway,
            end,
            ends[index === 0 ? 1 : 0],
            profile,
          ),
        )
        .filter(Boolean);
    }),
  };
}

// Theme-aware entry point: returns the variant the active theme wants
// alongside a `kind` discriminator so the layer can pick its render
// pipeline. Dark = wedge + gradient; light = dashed extended centerline.
export function buildRunwayApproachVisualization(
  runwayMap: RunwayAnnotationRecord,
  {
    zoom,
    theme = "dark",
    distanceScale = 1,
    activeRunways = null,
  }: RunwayAnnotationRecord = {},
) {
  if (theme === "light") {
    return {
      kind: "approach-lines",
      data: buildRunwayApproachLineCollection(runwayMap, { zoom, distanceScale }),
    };
  }
  return {
    kind: "approach-beams",
    data: buildRunwayApproachBeamCollection(runwayMap, {
      zoom,
      distanceScale,
      activeRunways,
    }),
  };
}

const NM_TO_METERS = 1852;
const APPROACH_GUIDE_MAX_NM = 14;
const DEPARTURE_GUIDE_MAX_NM = 8;

export function buildActiveRunwayApproachGuides(
  runwayMap: RunwayAnnotationRecord,
  {
    activeRunways = null,
  }: {
    zoom?: unknown;
    activeRunways?: ActiveRunwayAnalysis | null;
  } = {},
) {
  const features: Record<string, any>[] = [];
  const tickLabels: { key: string; label: string; lat: number; lon: number; kind: "approach" | "departure" }[] = [];
  const activeBadges: {
    key: string;
    ident: string;
    role: string;
    lat: number;
    lon: number;
  }[] = [];

  if (!activeRunways || activeRunways.activeEndKeys.size === 0) {
    return {
      guides: { type: "FeatureCollection" as const, features },
      tickLabels,
      activeBadges,
    };
  }

  for (const runway of runwayMap?.runways || []) {
    const ends = (runway.ends || []).filter(
      (end: any) => Number.isFinite(end.lat) && Number.isFinite(end.lon),
    );
    if (ends.length < 2) continue;

    for (let i = 0; i < 2; i += 1) {
      const end = ends[i];
      const opp = ends[i === 0 ? 1 : 0];
      const key = runwayEndKey(runway.id, end.ident);
      if (!activeRunways.activeEndKeys.has(key)) continue;

      const activity = activeRunways.endsByKey[key];
      const role = activity?.role || "wind";
      const showApproachSide = role === "arrival" || role === "both" || role === "wind";
      // Only draw departure climb-out guide when live departing traffic confirms it.
      const showDepartureSide = role === "departure" || role === "both";

      // Vector extending OUTWARD behind the landing threshold (approach side)
      const approachVector = runwayEndVector(end, opp);
      // Vector extending OUTWARD past the far end (departure climb-out side)
      const departureVector = runwayEndVector(opp, end);

      if (showApproachSide && approachVector) {
        const atApproach = (distMeters: number, lateralMeters = 0) =>
          coordinateFromVectorMeters({
            end,
            vector: approachVector,
            distance: distMeters,
            lateral: lateralMeters,
          });

        // 1. Subtle 2.8°-half-angle localizer feather near the threshold (0 -> 2.6 NM)
        const featherDist = 2.6 * NM_TO_METERS;
        const featherHalfWidth = Math.tan((2.8 * Math.PI) / 180) * featherDist;
        features.push({
          type: "Feature",
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                atApproach(0, 0),
                atApproach(featherDist, featherHalfWidth),
                atApproach(featherDist, -featherHalfWidth),
                atApproach(0, 0),
              ],
            ],
          },
          properties: {
            guideRole: "feather",
            runwayId: runway.id,
            runwayEnd: end.ident,
          },
        });

        // 2. Continuous three-stage tapered extended centerline (0-4, 4-9, 9-14 NM)
        const approachBands: Array<[number, number, string]> = [
          [0, 4, "guide-near"],
          [4, 9, "guide-mid"],
          [9, APPROACH_GUIDE_MAX_NM, "guide-far"],
        ];
        for (const [startNm, endNm, guideRole] of approachBands) {
          features.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                atApproach(startNm * NM_TO_METERS),
                atApproach(endNm * NM_TO_METERS),
              ],
            },
            properties: {
              guideRole,
              runwayId: runway.id,
              runwayEnd: end.ident,
            },
          });
        }

        // 3. Precision distance cross-ticks at 3 NM, 5 NM, 10 NM
        const tickSpecs: Array<[number, number, boolean]> = [
          [3, 360, false],
          [5, 520, true],
          [10, 720, true],
        ];
        for (const [nm, halfWidthMeters, labeled] of tickSpecs) {
          const distMeters = nm * NM_TO_METERS;
          features.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                atApproach(distMeters, -halfWidthMeters),
                atApproach(distMeters, halfWidthMeters),
              ],
            },
            properties: {
              guideRole: "tick",
              distanceNm: nm,
              runwayId: runway.id,
              runwayEnd: end.ident,
            },
          });
          if (labeled) {
            const labelCoord = atApproach(distMeters, halfWidthMeters + 340);
            tickLabels.push({
              key: `${key}-tick-${nm}`,
              label: `${nm} NM`,
              lat: labelCoord[1],
              lon: labelCoord[0],
              kind: "approach",
            });
          }
        }

        // 4. Active threshold pill badge 2.2 NM out along approach ray so it
        // never crowds the central airport badge or neighbouring thresholds.
        const badgeCoord = atApproach(2.2 * NM_TO_METERS, 0);
        activeBadges.push({
          key: `${key}-arr-badge`,
          ident: String(end.ident || "").toUpperCase(),
          role: role === "wind" ? "wind" : "arrival",
          lat: badgeCoord[1],
          lon: badgeCoord[0],
        });
      }

      if (showDepartureSide && departureVector) {
        const atDeparture = (distMeters: number, lateralMeters = 0) =>
          coordinateFromVectorMeters({
            end: opp,
            vector: departureVector,
            distance: distMeters,
            lateral: lateralMeters,
          });

        // Lighter two-stage departure climb-out guide (0-4 NM, 4-8 NM)
        const depBands: Array<[number, number, string]> = [
          [0, 4, "departure-near"],
          [4, DEPARTURE_GUIDE_MAX_NM, "departure-far"],
        ];
        for (const [startNm, endNm, guideRole] of depBands) {
          features.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                atDeparture(startNm * NM_TO_METERS),
                atDeparture(endNm * NM_TO_METERS),
              ],
            },
            properties: {
              guideRole,
              runwayId: runway.id,
              runwayEnd: end.ident,
            },
          });
        }

        // Subtle departure chevron/tick at 3 NM & 5 NM
        for (const [nm, halfWidthMeters] of [
          [3, 280],
          [5, 380],
        ] as const) {
          const distMeters = nm * NM_TO_METERS;
          // Small forward-pointing chevron indicating outbound climb direction
          features.push({
            type: "Feature",
            geometry: {
              type: "LineString",
              coordinates: [
                atDeparture(distMeters - 220, -halfWidthMeters),
                atDeparture(distMeters + 120, 0),
                atDeparture(distMeters - 220, halfWidthMeters),
              ],
            },
            properties: {
              guideRole: "departure-chevron",
              distanceNm: nm,
              runwayId: runway.id,
              runwayEnd: end.ident,
            },
          });
        }

        // Separate departure badge 2.2 NM out along the climb-out ray so
        // arrival, departure, and central airport badges never collide.
        const depBadgeCoord = atDeparture(2.2 * NM_TO_METERS, 0);
        activeBadges.push({
          key: `${key}-dep-badge`,
          ident: String(end.ident || "").toUpperCase(),
          role: "departure",
          lat: depBadgeCoord[1],
          lon: depBadgeCoord[0],
        });
      }
    }
  }

  return {
    guides: { type: "FeatureCollection" as const, features },
    tickLabels,
    activeBadges,
  };
}

export function resolveRunwayAnnotationVisibility({
  showRunwayBeams = true,
}: RunwayAnnotationRecord = {}) {
  return {
    showBeams: Boolean(showRunwayBeams),
    showBadges: true,
  };
}

export function buildRunwayCenterlineCollection(
  runwayMap: RunwayAnnotationRecord,
  activeRunways?: ActiveRunwayAnalysis | null,
) {
  const hasActiveFilter = Boolean(
    activeRunways && activeRunways.activeRunwayIds.size > 0,
  );
  return {
    type: "FeatureCollection",
    properties: {
      airport: runwayMap?.airport || "",
      source: runwayMap?.source || "Runway geometry",
      cycle: runwayMap?.cycle || "",
    },
    features: (runwayMap?.runways || [])
      .map((runway) => {
        const centerline = runway.centerline;
        if (
          centerline?.type !== "Feature" ||
          centerline.geometry?.type !== "LineString"
        ) {
          return null;
        }
        if (!hasActiveFilter) return centerline;
        const active = activeRunways!.activeRunwayIds.has(String(runway.id ?? ""));
        return {
          ...centerline,
          properties: {
            ...(centerline.properties || {}),
            runwayId: runway.id,
            active,
            hasActiveFilter: true,
          },
        };
      })
      .filter(Boolean),
  };
}
