import { AIRSPACE_LEVEL_IDS, normalizeAirspaceLevel } from "@/models/airport/airspaceLevelModel";
import { pointInGeoJsonGeometry } from "@/models/airport/airspaceSelectionModel";
import { NEARBY_EXPLORER_RADIUS_NM } from "@/models/airport/nearbyExplorerRadiusModel";

type AirspaceRecord = Record<string, any>;
type Anchor = { lat?: unknown; lon?: unknown } | null | undefined;

// OpenAIP airspace `type` codes.
const OPENAIP_AIRSPACE_TYPE = Object.freeze({
  OTHER: 0,
  RESTRICTED: 1,
  DANGER: 2,
  PROHIBITED: 3,
  CTR: 4,
  TMZ: 5,
  RMZ: 6,
  TMA: 7,
  TRA: 8,
  TSA: 9,
  FIR: 10,
  UIR: 11,
  ADIZ: 12,
  ATZ: 13,
  MATZ: 14,
  AIRWAY: 15,
  WARNING: 18,
  HTZ: 20,
  GLIDING_SECTOR: 21,
  TIZ: 23,
  TIA: 24,
  CTA: 26,
  AERIAL_SPORTING: 28,
  LOW_ALTITUDE_OVERFLIGHT_RESTRICTION: 29,
  MCTR: 36,
});

// OpenAIP `icaoClass` codes.
const ICAO_CLASS_LETTERS: Record<number, string> = {
  0: "A",
  1: "B",
  2: "C",
  3: "D",
  4: "E",
  5: "F",
  6: "G",
};

const TYPE_CODE_BY_LABEL: Record<string, number> = {
  "Other": OPENAIP_AIRSPACE_TYPE.OTHER,
  "Restricted Area": OPENAIP_AIRSPACE_TYPE.RESTRICTED,
  "Danger Area": OPENAIP_AIRSPACE_TYPE.DANGER,
  "Prohibited Area": OPENAIP_AIRSPACE_TYPE.PROHIBITED,
  "CTR": OPENAIP_AIRSPACE_TYPE.CTR,
  "TMA": OPENAIP_AIRSPACE_TYPE.TMA,
  "TRA": OPENAIP_AIRSPACE_TYPE.TRA,
  "TSA": OPENAIP_AIRSPACE_TYPE.TSA,
  "ATZ": OPENAIP_AIRSPACE_TYPE.ATZ,
  "MATZ": OPENAIP_AIRSPACE_TYPE.MATZ,
  "CTA": OPENAIP_AIRSPACE_TYPE.CTA,
  "Low Altitude Overflight Restriction":
    OPENAIP_AIRSPACE_TYPE.LOW_ALTITUDE_OVERFLIGHT_RESTRICTION,
  "MCTR": OPENAIP_AIRSPACE_TYPE.MCTR,
};

// Restricted, prohibited and danger areas, plus the temporary (TFR-like)
// reservations OpenAIP publishes.
const SPECIAL_USE_TYPES = new Set<number>([
  OPENAIP_AIRSPACE_TYPE.RESTRICTED,
  OPENAIP_AIRSPACE_TYPE.DANGER,
  OPENAIP_AIRSPACE_TYPE.PROHIBITED,
  OPENAIP_AIRSPACE_TYPE.TRA,
  OPENAIP_AIRSPACE_TYPE.TSA,
  OPENAIP_AIRSPACE_TYPE.LOW_ALTITUDE_OVERFLIGHT_RESTRICTION,
]);

// Terminal airspace an airport owns. US Class B/C/D surfaces arrive as CTR.
const TERMINAL_TYPES = new Set<number>([
  OPENAIP_AIRSPACE_TYPE.OTHER,
  OPENAIP_AIRSPACE_TYPE.CTR,
  OPENAIP_AIRSPACE_TYPE.TMA,
  OPENAIP_AIRSPACE_TYPE.ATZ,
  OPENAIP_AIRSPACE_TYPE.MATZ,
  OPENAIP_AIRSPACE_TYPE.HTZ,
  OPENAIP_AIRSPACE_TYPE.TIZ,
  OPENAIP_AIRSPACE_TYPE.TIA,
  OPENAIP_AIRSPACE_TYPE.CTA,
  OPENAIP_AIRSPACE_TYPE.MCTR,
]);

const TERMINAL_CLASSES = new Set(["A", "B", "C", "D"]);

export type AirspaceChartCategory =
  | "class-b"
  | "class-c"
  | "class-d"
  | "special-use"
  | "other";

export function resolveAirspaceTypeCode(airspace: AirspaceRecord | null | undefined) {
  const raw = airspace?.type;
  if (raw !== null && raw !== undefined && raw !== "" && Number.isFinite(Number(raw))) {
    return Number(raw);
  }
  const fromLabel = TYPE_CODE_BY_LABEL[String(airspace?.typeLabel || "").trim()];
  return fromLabel ?? -1;
}

export function resolveAirspaceClassLetter(airspace: AirspaceRecord | null | undefined) {
  const label = String(airspace?.classLabel || "").trim().toUpperCase();
  if (/^[A-G]$/.test(label)) return label;
  const raw = airspace?.icaoClass;
  if (raw === null || raw === undefined || raw === "") return "";
  return ICAO_CLASS_LETTERS[Number(raw)] || "";
}

export function isSpecialUseAirspace(airspace: AirspaceRecord | null | undefined) {
  return SPECIAL_USE_TYPES.has(resolveAirspaceTypeCode(airspace));
}

function isTerminalAirspace(airspace: AirspaceRecord) {
  return (
    TERMINAL_TYPES.has(resolveAirspaceTypeCode(airspace)) &&
    TERMINAL_CLASSES.has(resolveAirspaceClassLetter(airspace))
  );
}

export function resolveAirspaceChartCategory(
  airspace: AirspaceRecord | null | undefined,
): AirspaceChartCategory {
  if (isSpecialUseAirspace(airspace)) return "special-use";
  switch (resolveAirspaceClassLetter(airspace)) {
    case "B":
      return "class-b";
    case "C":
      return "class-c";
    case "D":
      return "class-d";
    default:
      return "other";
  }
}

/**
 * Airspaces shown for a display level.
 *
 * "airport" keeps the terminal airspace (Class A-D CTR/TMA/CTA-type) that
 * contains the anchor airport plus the other pieces of the same named area
 * (Class B shelves, TMA sectors), and special-use areas within the radius.
 * Without an anchor it keeps every Class A-D terminal and special-use area.
 */
export function filterAirspacesForLevel(
  airspaces: AirspaceRecord[] = [],
  level: unknown,
  { anchor = null, radiusNm = NEARBY_EXPLORER_RADIUS_NM }: { anchor?: Anchor; radiusNm?: number } = {},
) {
  const normalizedLevel = normalizeAirspaceLevel(level);
  if (normalizedLevel === AIRSPACE_LEVEL_IDS.OFF) return [];
  if (normalizedLevel === AIRSPACE_LEVEL_IDS.ALL) return airspaces;

  const point = anchorPoint(anchor);
  if (!point) {
    return airspaces.filter(
      (airspace) => isTerminalAirspace(airspace) || isSpecialUseAirspace(airspace),
    );
  }

  const ownNames = new Set(
    airspaces
      .filter(
        (airspace) =>
          isTerminalAirspace(airspace) &&
          pointInGeoJsonGeometry(point, airspace?.geometry),
      )
      .map((airspace) => terminalNameKey(airspace?.name))
      .filter(Boolean),
  );

  return airspaces.filter((airspace) => {
    if (isSpecialUseAirspace(airspace)) {
      return geometryDistanceNm(point, airspace?.geometry) <= radiusNm;
    }
    if (!isTerminalAirspace(airspace)) return false;
    const key = terminalNameKey(airspace?.name);
    return (
      (Boolean(key) && ownNames.has(key)) ||
      pointInGeoJsonGeometry(point, airspace?.geometry)
    );
  });
}

/** "NEW YORK CLASS B", "LONDON TMA 3", "CTR FRANKFURT" -> the shared place name. */
export function terminalNameKey(name: unknown) {
  let key = String(name || "")
    .toUpperCase()
    .replace(/\bCLASS\s+[A-G]\d?\b/g, " ")
    .replace(/\b(CTR|TMA|CTA|ATZ|MATZ|MCTR|TIZ|TIA|HTZ)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  let previous = "";
  while (previous !== key) {
    previous = key;
    key = key.replace(/\s+(\d+[A-Z]?|[IVX]+|[A-Z])$/, "").trim();
  }
  return key;
}

function anchorPoint(anchor: Anchor) {
  const lat = Number(anchor?.lat);
  const lon = Number(anchor?.lon);
  if (anchor?.lat == null || anchor?.lon == null) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return [lon, lat];
}

function geometryDistanceNm(point: number[], geometry: AirspaceRecord = {}) {
  if (pointInGeoJsonGeometry(point, geometry)) return 0;
  const [lon0, lat0] = point;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const toXy = ([lon, lat]: number[]) => [(lon - lon0) * 60 * cosLat, (lat - lat0) * 60];
  const polygons =
    geometry?.type === "Polygon"
      ? [geometry.coordinates]
      : geometry?.type === "MultiPolygon"
        ? geometry.coordinates
        : [];
  let best = Infinity;
  for (const polygon of polygons || []) {
    for (const ring of polygon || []) {
      for (let i = 1; i < (ring?.length || 0); i += 1) {
        best = Math.min(best, segmentDistance(toXy(ring[i - 1]), toXy(ring[i])));
      }
    }
  }
  return best;
}

function segmentDistance([ax, ay]: number[], [bx, by]: number[]) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
  return Math.hypot(ax + t * dx, ay + t * dy);
}
