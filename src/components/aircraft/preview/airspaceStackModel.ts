import {
  resolveAirspaceChartCategory,
  type AirspaceChartCategory,
} from "@/features/airport/map/airspaceChartModel";

type AirspaceRecord = Record<string, any>;

// OpenAIP vertical limit units.
const UNIT_METER = 0;
const UNIT_FEET = 1;
const UNIT_FLIGHT_LEVEL = 6;
const FEET_PER_METER = 3.28084;
const UNKNOWN_TOP_HEADROOM = 1.15;
const MIN_SEGMENT_PCT = 7;
const MIN_LABEL_GAP_PCT = 16;

export type AirspaceStackSegment = {
  id: string;
  name: string;
  category: AirspaceChartCategory;
  floorFt: number;
  ceilingFt: number | null;
  floorLabel: string;
  ceilingLabel: string;
  bottomPct: number;
  heightPct: number;
  lane: number;
  active: boolean;
};

/** Feet above the surface or sea level; null when the limit is unknown or unlimited. */
export function resolveAirspaceLimitFeet(limit: unknown, label: unknown = ""): number | null {
  const record = limit && typeof limit === "object" ? (limit as AirspaceRecord) : null;
  const value = Number(record?.value);
  if (record && Number.isFinite(value)) {
    const unit = Number(record.unit);
    if (unit === UNIT_FLIGHT_LEVEL) return value * 100;
    if (unit === UNIT_METER) return Math.round(value * FEET_PER_METER);
    if (unit === UNIT_FEET) return value;
  }
  const text = String(label || "").trim().toUpperCase();
  if (!text) return null;
  if (/^(SFC|GND)\b/.test(text)) return 0;
  const flightLevel = text.match(/^FL\s*(\d+)/);
  if (flightLevel) return Number(flightLevel[1]) * 100;
  const feet = text.match(/^([\d,.]+)\s*FT\b/);
  if (feet) return Number(feet[1].replace(/,/g, ""));
  const meters = text.match(/^([\d,.]+)\s*M\b/);
  if (meters) return Math.round(Number(meters[1].replace(/,/g, "")) * FEET_PER_METER);
  return null;
}

/** Short scale label: "SFC", "2500 ft", "700 AGL", "FL195". */
export function formatStackLimitLabel(label: unknown, zh = false) {
  const text = String(label || "").trim();
  if (!text) return "";
  if (/^(SFC|GND)$/i.test(text)) return zh ? "地表" : "SFC";
  const flightLevel = text.match(/^FL\s*(\d+)/i);
  if (flightLevel) return `FL${flightLevel[1]}`;
  const agl = text.match(/^([\d,.]+)\s*(ft|m)\s+AGL$/i);
  if (agl) return `${agl[1]}${agl[2].toLowerCase() === "m" ? " m" : ""} AGL`;
  const msl = text.match(/^([\d,.]+)\s*(ft|m)(?:\s+MSL)?$/i);
  if (msl) return `${msl[1]} ${msl[2].toLowerCase()}`;
  return text;
}

/**
 * Lays the airspaces under a tap out bottom to top by floor and ceiling on a
 * square-root altitude scale, so low surface areas stay readable under high
 * TMAs. Overlapping ranges share the bar side by side in lanes.
 */
export function buildAirspaceStack(
  airspaces: AirspaceRecord[] = [],
  activeId = "",
  { zh = false, labelGapPct = MIN_LABEL_GAP_PCT }: { zh?: boolean; labelGapPct?: number } = {},
) {
  const items = airspaces
    .map((airspace) => {
      const floorFt = resolveAirspaceLimitFeet(airspace?.lowerLimit, airspace?.lowerLimitLabel) ?? 0;
      const ceilingFt = resolveAirspaceLimitFeet(airspace?.upperLimit, airspace?.upperLimitLabel);
      return {
        airspace,
        id: String(airspace?.id || "").trim(),
        floorFt,
        ceilingFt: ceilingFt !== null && ceilingFt > floorFt ? ceilingFt : null,
      };
    })
    .filter((item) => item.id)
    .sort(
      (a, b) =>
        a.floorFt - b.floorFt ||
        (a.ceilingFt ?? Infinity) - (b.ceilingFt ?? Infinity) ||
        a.id.localeCompare(b.id),
    );

  const knownTop = Math.max(
    0,
    ...items.map((item) => item.ceilingFt ?? item.floorFt),
  );
  const topFt = items.some((item) => item.ceilingFt === null)
    ? Math.max(knownTop * UNKNOWN_TOP_HEADROOM, 1)
    : Math.max(knownTop, 1);
  const pct = (feet: number) => Math.min(100, (Math.sqrt(Math.max(0, feet)) / Math.sqrt(topFt)) * 100);

  const laneCeilings: number[] = [];
  const segments: AirspaceStackSegment[] = items.map((item) => {
    const ceiling = item.ceilingFt ?? topFt;
    let lane = laneCeilings.findIndex((laneTop) => laneTop <= item.floorFt);
    if (lane < 0) {
      lane = laneCeilings.length;
      laneCeilings.push(ceiling);
    } else {
      laneCeilings[lane] = ceiling;
    }
    const bottomPct = Math.min(pct(item.floorFt), 100 - MIN_SEGMENT_PCT);
    const heightPct = Math.max(MIN_SEGMENT_PCT, pct(ceiling) - bottomPct);
    return {
      id: item.id,
      name: String(item.airspace?.name || "").trim(),
      category: resolveAirspaceChartCategory(item.airspace),
      floorFt: item.floorFt,
      ceilingFt: item.ceilingFt,
      floorLabel: formatStackLimitLabel(item.airspace?.lowerLimitLabel, zh),
      ceilingLabel: formatStackLimitLabel(item.airspace?.upperLimitLabel, zh),
      bottomPct,
      heightPct,
      lane,
      active: false,
    };
  });

  const active =
    segments.find((segment) => segment.id === activeId) || segments[0] || null;
  if (active) active.active = true;

  return {
    segments,
    laneCount: Math.max(1, laneCeilings.length),
    labels: active ? resolveStackLabelPositions(active, labelGapPct) : null,
  };
}

/** Floor and ceiling label positions for the active segment, kept apart. */
function resolveStackLabelPositions(segment: AirspaceStackSegment, minGapPct: number) {
  let floorPct = segment.bottomPct;
  let ceilingPct = segment.bottomPct + segment.heightPct;
  const gap = ceilingPct - floorPct;
  if (gap < minGapPct) {
    const middle = (floorPct + ceilingPct) / 2;
    floorPct = middle - minGapPct / 2;
    ceilingPct = middle + minGapPct / 2;
    if (floorPct < 0) {
      ceilingPct -= floorPct;
      floorPct = 0;
    }
    if (ceilingPct > 100) {
      floorPct -= ceilingPct - 100;
      ceilingPct = 100;
    }
  }
  return {
    floor: { label: segment.floorLabel, pct: floorPct },
    ceiling: { label: segment.ceilingLabel, pct: ceilingPct },
  };
}
