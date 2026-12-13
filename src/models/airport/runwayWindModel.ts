import type { ActiveRunwayAnalysis, ActiveRunwayRole } from "./activeRunwayModel";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export type CrosswindSide = "L" | "R" | "none";

export type RunwayWindEntry = {
  key: string;
  runwayId: string;
  ident: string;
  active: boolean;
  role: ActiveRunwayRole | null;
  inboundHeadingDeg: number;
  /** Wind direction relative to runway inbound heading (-180..+180; >0 from right, <0 from left) */
  relativeWindDeg: number;
  /** Positive = headwind, negative = tailwind (knots) */
  headwindKt: number;
  /** Non-negative crosswind magnitude (knots) */
  crosswindKt: number;
  crosswindSide: CrosswindSide;
  gustHeadwindKt: number | null;
  gustCrosswindKt: number | null;
};

export type RunwayWindSummary =
  | {
      status: "unavailable";
      basis: "none";
      windDirDeg: null;
      windSpeedKt: null;
      windGustKt: null;
      entries: [];
    }
  | {
      status: "calm";
      basis: "none";
      windDirDeg: null;
      windSpeedKt: 0;
      windGustKt: null;
      entries: [];
    }
  | {
      status: "variable";
      basis: "none";
      windDirDeg: null;
      windSpeedKt: number;
      windGustKt: number | null;
      entries: [];
    }
  | {
      status: "steady";
      basis: "active" | "favored";
      windDirDeg: number;
      windSpeedKt: number;
      windGustKt: number | null;
      entries: RunwayWindEntry[];
    };

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function normalizeSignedDeg(deg: number): number {
  let d = normalizeDeg(deg);
  if (d > 180) d -= 360;
  return d;
}

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG_TO_RAD;
  const p2 = lat2 * DEG_TO_RAD;
  const dl = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG);
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function buildEntry(params: {
  key: string;
  runwayId: string;
  ident: string;
  active: boolean;
  role: ActiveRunwayRole | null;
  inboundHeadingDeg: number;
  windDirDeg: number;
  windSpeedKt: number;
  windGustKt: number | null;
}): RunwayWindEntry {
  const relativeWindDeg = normalizeSignedDeg(params.windDirDeg - params.inboundHeadingDeg);
  const rad = relativeWindDeg * DEG_TO_RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const headwindKt = Math.round(params.windSpeedKt * cos);
  const rawCross = params.windSpeedKt * sin;
  const crosswindKt = Math.round(Math.abs(rawCross));
  const crosswindSide: CrosswindSide =
    crosswindKt === 0 || Math.abs(sin) < 0.02
      ? "none"
      : rawCross > 0
        ? "R"
        : "L";

  const hasGust = params.windGustKt !== null && params.windGustKt > params.windSpeedKt;
  const gustHeadwindKt = hasGust ? Math.round(params.windGustKt! * cos) : null;
  const gustCrosswindKt = hasGust ? Math.round(Math.abs(params.windGustKt! * sin)) : null;

  return {
    key: params.key,
    runwayId: params.runwayId,
    ident: params.ident,
    active: params.active,
    role: params.role,
    inboundHeadingDeg: Math.round(params.inboundHeadingDeg),
    relativeWindDeg: Math.round(relativeWindDeg),
    headwindKt,
    crosswindKt,
    crosswindSide,
    gustHeadwindKt,
    gustCrosswindKt,
  };
}

/**
 * Computes headwind/tailwind and crosswind components for an airport's runways
 * using true-north runway bearings and true-north METAR wind reports.
 *
 * - Never fabricates wind components for calm (`00000KT`) or variable (`VRB`) winds.
 * - Prefers traffic-confirmed active runway ends when available; otherwise displays
 *   each physical runway's wind-favored end without claiming it is active.
 */
export function analyzeRunwayWind({
  runwayMap,
  activeRunways = null,
  metar = null,
}: {
  runwayMap: Record<string, any> | null | undefined;
  activeRunways?: ActiveRunwayAnalysis | null;
  metar?: Record<string, any> | null;
}): RunwayWindSummary {
  const runways = Array.isArray(runwayMap?.runways) ? runwayMap.runways : [];
  if (!metar || runways.length === 0) {
    return {
      status: "unavailable",
      basis: "none",
      windDirDeg: null,
      windSpeedKt: null,
      windGustKt: null,
      entries: [],
    };
  }

  const windSpeedKt = finiteNumber(metar.rawWspd);
  const windGustKt = finiteNumber(metar.rawWgst);
  const windDirRaw = metar.rawWvrb ? null : finiteNumber(metar.rawWdir);

  if (windSpeedKt === null || windSpeedKt < 0) {
    return {
      status: "unavailable",
      basis: "none",
      windDirDeg: null,
      windSpeedKt: null,
      windGustKt: null,
      entries: [],
    };
  }

  if (windSpeedKt === 0) {
    return {
      status: "calm",
      basis: "none",
      windDirDeg: null,
      windSpeedKt: 0,
      windGustKt: null,
      entries: [],
    };
  }

  if (metar.rawWvrb || windDirRaw === null) {
    return {
      status: "variable",
      basis: "none",
      windDirDeg: null,
      windSpeedKt: Math.round(windSpeedKt),
      windGustKt: windGustKt !== null && windGustKt > windSpeedKt ? Math.round(windGustKt) : null,
      entries: [],
    };
  }

  const windDirDeg = normalizeDeg(windDirRaw);
  const normalizedGust =
    windGustKt !== null && windGustKt > windSpeedKt ? windGustKt : null;

  type ParsedEnd = {
    key: string;
    runwayId: string;
    ident: string;
    inboundHeadingDeg: number;
    active: boolean;
    role: ActiveRunwayRole | null;
  };

  const parsedRunways: ParsedEnd[][] = [];
  const allActiveEnds: ParsedEnd[] = [];
  const hasTrafficActive =
    activeRunways?.source === "traffic" && activeRunways.activeEndKeys.size > 0;

  for (const runway of runways) {
    const ends = (Array.isArray(runway?.ends) ? runway.ends : []).filter(
      (end: any) => Number.isFinite(Number(end?.lat)) && Number.isFinite(Number(end?.lon)),
    );
    if (ends.length < 2) continue;

    const runwayId = String(runway.id ?? "");
    const pair: ParsedEnd[] = [];
    for (let i = 0; i < 2; i += 1) {
      const end = ends[i];
      const opp = ends[i === 0 ? 1 : 0];
      const ident = String(end.ident ?? "").trim().toUpperCase();
      if (!ident) continue;
      const key = `${runwayId}:${ident}`;
      const activity = activeRunways?.endsByKey?.[key] ?? null;
      const active = Boolean(hasTrafficActive && activity?.active);
      const parsed: ParsedEnd = {
        key,
        runwayId,
        ident,
        inboundHeadingDeg: bearingDeg(
          Number(end.lat),
          Number(end.lon),
          Number(opp.lat),
          Number(opp.lon),
        ),
        active,
        role: activity?.role ?? null,
      };
      pair.push(parsed);
      if (active) allActiveEnds.push(parsed);
    }
    if (pair.length > 0) parsedRunways.push(pair);
  }

  if (parsedRunways.length === 0) {
    return {
      status: "unavailable",
      basis: "none",
      windDirDeg: null,
      windSpeedKt: null,
      windGustKt: null,
      entries: [],
    };
  }

  const basis: "active" | "favored" = allActiveEnds.length > 0 ? "active" : "favored";
  const selectedEnds: ParsedEnd[] = [];
  const seenIdents = new Set<string>();

  if (basis === "active") {
    for (const end of allActiveEnds) {
      if (seenIdents.has(end.ident)) continue;
      seenIdents.add(end.ident);
      selectedEnds.push(end);
    }
  } else {
    for (const pair of parsedRunways) {
      let best = pair[0];
      let bestHead = -Infinity;
      for (const end of pair) {
        const hw = windSpeedKt * Math.cos(normalizeSignedDeg(windDirDeg - end.inboundHeadingDeg) * DEG_TO_RAD);
        if (hw > bestHead) {
          bestHead = hw;
          best = end;
        }
      }
      if (seenIdents.has(best.ident)) continue;
      seenIdents.add(best.ident);
      selectedEnds.push(best);
    }
  }

  const entries = selectedEnds
    .map((end) =>
      buildEntry({
        ...end,
        windDirDeg,
        windSpeedKt,
        windGustKt: normalizedGust,
      }),
    )
    .sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      if (b.headwindKt !== a.headwindKt) return b.headwindKt - a.headwindKt;
      return a.ident.localeCompare(b.ident);
    });

  return {
    status: "steady",
    basis,
    windDirDeg: Math.round(windDirDeg),
    windSpeedKt: Math.round(windSpeedKt),
    windGustKt: normalizedGust !== null ? Math.round(normalizedGust) : null,
    entries,
  };
}
