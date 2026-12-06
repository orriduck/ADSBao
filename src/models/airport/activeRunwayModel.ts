// Active runway inference model.
// Combines live terminal aircraft alignment (highest authority) with METAR
// headwind scoring (fallback/tiebreaker) to classify each runway and runway end
// as active (arrival / departure / wind) or inactive (standby).

const EARTH_RADIUS_NM = 3440.065;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const ARRIVAL_MAX_DIST_NM = 18;
const ARRIVAL_MAX_XTE_NM = 0.85;
const ARRIVAL_MAX_HDG_ERR_DEG = 16;
const ARRIVAL_MAX_ALT_FT = 6500;

// Departure detection must only fire on initial runway-heading climb-out
// (liftoff -> first turn). Loose gates let a jet that departed 22R and turned
// left onto ~130° over the harbor falsely trigger a crosswind runway like 14.
const DEPARTURE_MAX_DIST_NM = 3.5;
const DEPARTURE_MAX_XTE_NM = 0.35;
const DEPARTURE_MAX_HDG_ERR_DEG = 14;
const DEPARTURE_MIN_VR_FPM = 400;
const DEPARTURE_MAX_ALT_FT = 2800;
const MAX_DEPARTURE_TAILWIND_KT = 8;

const MIN_WIND_SPEED_KT = 3;
const PARALLEL_HEADING_TOLERANCE_DEG = 18;

export type ActiveRunwayRole = "arrival" | "departure" | "both" | "wind" | "standby";

export type RunwayEndActivity = {
  runwayId: string;
  ident: string;
  active: boolean;
  role: ActiveRunwayRole;
  arrivalCount: number;
  departureCount: number;
  headwindKt: number | null;
  inboundHeadingDeg: number;
};

export type ActiveRunwayAnalysis = {
  /** Keyed by `${runwayId}:${ident}` */
  endsByKey: Record<string, RunwayEndActivity>;
  /** Active runway IDs (a runway is active if either end is active) */
  activeRunwayIds: Set<string>;
  /** Active runway end keys (`${runwayId}:${ident}`) */
  activeEndKeys: Set<string>;
  /** Stable serialization key for memoizing Leaflet layer rebuilds */
  signature: string;
  /** Source of inference */
  source: "traffic" | "wind" | "none";
};

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function angleDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeDeg(a) - normalizeDeg(b));
  return Math.min(diff, 360 - diff);
}

function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG_TO_RAD;
  const p2 = lat2 * DEG_TO_RAD;
  const dl = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG);
}

function haversineNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * DEG_TO_RAD;
  const p2 = lat2 * DEG_TO_RAD;
  const dp = (lat2 - lat1) * DEG_TO_RAD;
  const dl = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dp / 2) ** 2 +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Projects a point onto an infinite ray starting at (originLat, originLon)
 * along `rayHeadingDeg`. Returns:
 *   alongNm: distance along the ray (>0 means in front of origin along ray)
 *   xteNm:   perpendicular cross-track distance in NM (>=0)
 */
function projectOntoRayNm(
  lat: number,
  lon: number,
  originLat: number,
  originLon: number,
  rayHeadingDeg: number,
): { alongNm: number; xteNm: number } {
  const cosLat = Math.cos(originLat * DEG_TO_RAD);
  const eastNm = (lon - originLon) * 60 * cosLat;
  const northNm = (lat - originLat) * 60;
  const rad = rayHeadingDeg * DEG_TO_RAD;
  const rx = Math.sin(rad);
  const ry = Math.cos(rad);
  const alongNm = eastNm * rx + northNm * ry;
  const crossNm = eastNm * ry - northNm * rx;
  return { alongNm, xteNm: Math.abs(crossNm) };
}

export function runwayEndKey(runwayId: unknown, ident: unknown): string {
  return `${String(runwayId ?? "")}:${String(ident ?? "").trim().toUpperCase()}`;
}

export function resolveActiveRunways({
  runwayMap,
  aircraft = [],
  metar = null,
}: {
  runwayMap: Record<string, any> | null | undefined;
  aircraft?: readonly Record<string, any>[];
  metar?: Record<string, any> | null;
}): ActiveRunwayAnalysis {
  const runways = Array.isArray(runwayMap?.runways) ? runwayMap.runways : [];
  const endsByKey: Record<string, RunwayEndActivity> = {};
  const activeRunwayIds = new Set<string>();
  const activeEndKeys = new Set<string>();

  if (!runways.length) {
    return {
      endsByKey,
      activeRunwayIds,
      activeEndKeys,
      signature: "empty",
      source: "none",
    };
  }

  // Extract METAR wind if directional and >= 3 kt
  const windDir =
    metar && !metar.rawWvrb && Number.isFinite(Number(metar.rawWdir))
      ? normalizeDeg(Number(metar.rawWdir))
      : null;
  const windSpeed =
    metar && Number.isFinite(Number(metar.rawWspd))
      ? Number(metar.rawWspd)
      : null;
  const hasUsableWind =
    windDir !== null && windSpeed !== null && windSpeed >= MIN_WIND_SPEED_KT;

  type EndCandidate = {
    key: string;
    runwayId: string;
    ident: string;
    lat: number;
    lon: number;
    oppositeLat: number;
    oppositeLon: number;
    inboundHeadingDeg: number; // Direction aircraft fly when landing on this end (end -> oppositeEnd)
    approachRayDeg: number; // Opposite of inboundHeadingDeg (extends outward from threshold)
    lengthNm: number;
    headwindKt: number | null;
    arrivalScore: number;
    arrivalCount: number;
    departureScore: number;
    departureCount: number;
  };

  const candidates: EndCandidate[] = [];

  for (const runway of runways) {
    const ends = (runway?.ends || []).filter(
      (end: any) => Number.isFinite(end?.lat) && Number.isFinite(end?.lon),
    );
    if (ends.length < 2) continue;

    const lengthNm = haversineNm(ends[0].lat, ends[0].lon, ends[1].lat, ends[1].lon);
    for (let i = 0; i < 2; i += 1) {
      const end = ends[i];
      const opp = ends[i === 0 ? 1 : 0];
      const inboundHeadingDeg = bearingDeg(end.lat, end.lon, opp.lat, opp.lon);
      const approachRayDeg = normalizeDeg(inboundHeadingDeg + 180);
      const headwindKt = hasUsableWind
        ? windSpeed! * Math.cos(angleDiffDeg(windDir!, inboundHeadingDeg) * DEG_TO_RAD)
        : null;
      candidates.push({
        key: runwayEndKey(runway.id, end.ident),
        runwayId: String(runway.id ?? ""),
        ident: String(end.ident ?? "").trim().toUpperCase(),
        lat: end.lat,
        lon: end.lon,
        oppositeLat: opp.lat,
        oppositeLon: opp.lon,
        inboundHeadingDeg,
        approachRayDeg,
        lengthNm,
        headwindKt,
        arrivalScore: 0,
        arrivalCount: 0,
        departureScore: 0,
        departureCount: 0,
      });
    }
  }

  // Score live airborne traffic against each runway end
  for (const ac of aircraft) {
    if (!ac || ac.onGround) continue;
    const lat = Number(ac.lat);
    const lon = Number(ac.lon);
    const track = Number(ac.track);
    const alt = Number(ac.altitude ?? ac.alt_baro);
    const vr = Number(ac.baroRate ?? ac.baro_rate ?? 0);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      !Number.isFinite(track) ||
      !Number.isFinite(alt) ||
      alt < 150
    ) {
      continue;
    }

    // Find best arrival match for this aircraft (so parallel runways don't double-count one plane)
    let bestArrival: { candidate: EndCandidate; weight: number } | null = null;
    let bestDeparture: { candidate: EndCandidate; weight: number } | null = null;

    for (const c of candidates) {
      // Arrival check: aircraft is on approach ray (in front of threshold) flying inboundHeadingDeg
      if (alt <= ARRIVAL_MAX_ALT_FT && (vr <= -120 || alt <= 3500)) {
        const hdgErr = angleDiffDeg(track, c.inboundHeadingDeg);
        if (hdgErr <= ARRIVAL_MAX_HDG_ERR_DEG) {
          const { alongNm, xteNm } = projectOntoRayNm(lat, lon, c.lat, c.lon, c.approachRayDeg);
          if (alongNm >= 0.2 && alongNm <= ARRIVAL_MAX_DIST_NM && xteNm <= ARRIVAL_MAX_XTE_NM) {
            const weight =
              (1 - xteNm / ARRIVAL_MAX_XTE_NM) * 0.55 +
              (1 - hdgErr / ARRIVAL_MAX_HDG_ERR_DEG) * 0.25 +
              (1 - alongNm / ARRIVAL_MAX_DIST_NM) * 0.2;
            if (!bestArrival || weight > bestArrival.weight) {
              bestArrival = { candidate: c, weight };
            }
          }
        }
      }

      // Departure check: initial runway-heading climb-out right past the far end
      // (before first SID/vector turn), rejecting strong tailwind runways.
      if (
        alt <= DEPARTURE_MAX_ALT_FT &&
        vr >= DEPARTURE_MIN_VR_FPM &&
        (c.headwindKt === null || c.headwindKt >= -MAX_DEPARTURE_TAILWIND_KT)
      ) {
        const hdgErr = angleDiffDeg(track, c.inboundHeadingDeg);
        if (hdgErr <= DEPARTURE_MAX_HDG_ERR_DEG) {
          const { alongNm, xteNm } = projectOntoRayNm(
            lat,
            lon,
            c.oppositeLat,
            c.oppositeLon,
            c.inboundHeadingDeg,
          );
          if (alongNm >= 0.15 && alongNm <= DEPARTURE_MAX_DIST_NM && xteNm <= DEPARTURE_MAX_XTE_NM) {
            const weight =
              (1 - xteNm / DEPARTURE_MAX_XTE_NM) * 0.55 +
              (1 - hdgErr / DEPARTURE_MAX_HDG_ERR_DEG) * 0.25 +
              (1 - alongNm / DEPARTURE_MAX_DIST_NM) * 0.2;
            if (!bestDeparture || weight > bestDeparture.weight) {
              bestDeparture = { candidate: c, weight };
            }
          }
        }
      }
    }

    if (bestArrival) {
      bestArrival.candidate.arrivalCount += 1;
      bestArrival.candidate.arrivalScore += bestArrival.weight;
    } else if (bestDeparture) {
      bestDeparture.candidate.departureCount += 1;
      bestDeparture.candidate.departureScore += bestDeparture.weight;
    }
  }

  const trafficArrivals = candidates
    .filter((c) => c.arrivalCount > 0)
    .sort((a, b) => b.arrivalScore - a.arrivalScore);
  const trafficDepartures = candidates
    .filter((c) => c.departureCount > 0)
    .sort((a, b) => b.departureScore - a.departureScore);

  let source: "traffic" | "wind" | "none" = "none";

  if (trafficArrivals.length > 0 || trafficDepartures.length > 0) {
    source = "traffic";
    // Mark confirmed traffic arrival ends (up to top 2)
    for (const c of trafficArrivals.slice(0, 2)) {
      activeEndKeys.add(c.key);
      activeRunwayIds.add(c.runwayId);
    }
    // Mark confirmed departure ends (including same-direction mixed-use runways,
    // while avoiding opposing-direction conflicts on the same runway)
    for (const c of trafficDepartures.slice(0, 2)) {
      if (activeEndKeys.has(c.key) || !activeRunwayIds.has(c.runwayId)) {
        activeEndKeys.add(c.key);
        activeRunwayIds.add(c.runwayId);
      }
    }
  } else if (hasUsableWind) {
    source = "wind";
    const byHeadwind = [...candidates].sort((a, b) => {
      const hwDiff = (b.headwindKt ?? -999) - (a.headwindKt ?? -999);
      if (Math.abs(hwDiff) > 1.5) return hwDiff;
      return b.lengthNm - a.lengthNm;
    });
    const best = byHeadwind[0];
    if (best && (best.headwindKt ?? 0) > 0) {
      activeEndKeys.add(best.key);
      activeRunwayIds.add(best.runwayId);
      // Include a parallel runway end with similar heading (e.g., 04L + 04R)
      for (const other of byHeadwind.slice(1)) {
        if (activeEndKeys.size >= 2) break;
        if (other.runwayId === best.runwayId) continue;
        if (angleDiffDeg(other.inboundHeadingDeg, best.inboundHeadingDeg) <= PARALLEL_HEADING_TOLERANCE_DEG) {
          activeEndKeys.add(other.key);
          activeRunwayIds.add(other.runwayId);
        }
      }
    }
  }

  for (const c of candidates) {
    const isActive = activeEndKeys.has(c.key);
    let role: ActiveRunwayRole = "standby";
    if (isActive) {
      if (c.arrivalCount > 0 && c.departureCount > 0) role = "both";
      else if (c.arrivalCount > 0) role = "arrival";
      else if (c.departureCount > 0) role = "departure";
      else role = "wind";
    }
    endsByKey[c.key] = {
      runwayId: c.runwayId,
      ident: c.ident,
      active: isActive,
      role,
      arrivalCount: c.arrivalCount,
      departureCount: c.departureCount,
      headwindKt: c.headwindKt,
      inboundHeadingDeg: c.inboundHeadingDeg,
    };
  }

  const signature =
    source === "none"
      ? "none"
      : `${source}:${Array.from(activeEndKeys)
          .sort()
          .map((k) => `${k}=${endsByKey[k]?.role}`)
          .join("|")}`;

  return {
    endsByKey,
    activeRunwayIds,
    activeEndKeys,
    signature,
    source,
  };
}
