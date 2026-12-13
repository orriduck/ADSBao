import type { ActiveRunwayAnalysis } from "./activeRunwayModel";
import { runwayEndKey } from "./activeRunwayModel";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

// Strict physical gates for zero-false-positive "On Final" reporting:
// Only aircraft already physically established on final approach for a
// traffic-confirmed active arrival runway are emitted.
const MIN_FINAL_DIST_NM = 0.2;
const MAX_FINAL_DIST_NM = 6.0;
const MAX_FINAL_XTE_NM = 0.2;
const MAX_TRACK_ERR_DEG = 10;
const MIN_ALT_AGL_FT = 100;
const MAX_ALT_AGL_FT = 2_200;
const GLIDESLOPE_FT_PER_NM = 318;
const GLIDESLOPE_MIN_RATIO = 0.65;
const GLIDESLOPE_MAX_RATIO = 1.35;
const GLIDESLOPE_PAD_FT = 250;

const DESCENT_VR_MAX_FPM = -200;
const LOW_FINAL_ALT_AGL_FT = 1_200;
const LOW_FINAL_VR_MAX_FPM = -50;
const GO_AROUND_VR_MIN_FPM = 300;

const REQUIRED_CONSECUTIVE_FRAMES = 2;
const TRACK_STATE_TTL_MS = 30_000;

// Parallel runways closer than 0.35 NM (~2,100 ft) are merged into a single
// corridor label (e.g. "28L/R") beyond 2.0 NM or whenever centerline separation
// is ambiguous (> 0.04 NM XTE), preventing L/R flicker on offset/parallel ILS.
const PARALLEL_GROUP_MAX_HDG_DIFF_DEG = 5;
const PARALLEL_GROUP_MAX_LAT_SEP_NM = 0.35;
const PARALLEL_EXACT_RESOLVE_MAX_DIST_NM = 2.0;
const PARALLEL_EXACT_RESOLVE_MAX_XTE_NM = 0.04;

export type OnFinalAircraftEntry = {
  id: string;
  callsign: string;
  aircraftType: string;
  runwayLabel: string;
  runwayKey: string;
  distanceNm: number;
  altitudeAglFt: number;
  groundSpeedKt: number | null;
  verticalRateFpm: number | null;
  aircraft: Record<string, any>;
};

type ArrivalEnd = {
  key: string;
  runwayId: string;
  ident: string;
  lat: number;
  lon: number;
  inboundHeadingDeg: number;
  approachRayDeg: number;
  corridorLabel: string;
  isParallelGrouped: boolean;
};

type FrameTrackState = {
  consecutiveFrames: number;
  lastSeenMs: number;
  lastAltAglFt: number;
  lastAltMs: number;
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

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function aircraftIdOf(ac: Record<string, any>, fallbackIndex: number): string {
  const raw = ac.icao24 || ac.hex || ac.id || ac.callsign || ac.flight;
  return raw ? String(raw).trim().toUpperCase() : `anon-${fallbackIndex}`;
}

function aircraftCallsignOf(ac: Record<string, any>): string {
  const raw = String(ac.callsign || ac.flight || ac.registration || ac.icao24 || ac.hex || "")
    .trim()
    .toUpperCase();
  return raw || "—";
}

function isWithinStrictGlideslope(alongNm: number, altAglFt: number): boolean {
  if (altAglFt < MIN_ALT_AGL_FT || altAglFt > MAX_ALT_AGL_FT) return false;
  const expectedAgl = alongNm * GLIDESLOPE_FT_PER_NM;
  const minAgl = Math.max(MIN_ALT_AGL_FT, expectedAgl * GLIDESLOPE_MIN_RATIO - GLIDESLOPE_PAD_FT);
  const maxAgl = Math.min(MAX_ALT_AGL_FT, expectedAgl * GLIDESLOPE_MAX_RATIO + GLIDESLOPE_PAD_FT);
  return altAglFt >= minAgl && altAglFt <= maxAgl;
}

function formatParallelCorridorLabel(idents: string[]): string {
  if (idents.length <= 1) return idents[0] ?? "";
  const parsed = idents.map((ident) => {
    const match = /^(\d{2})([LCR]?)$/.exec(ident);
    return match ? { num: match[1], side: match[2], raw: ident } : null;
  });
  if (parsed.every((item): item is { num: string; side: string; raw: string } => item !== null)) {
    const firstNum = parsed[0].num;
    if (parsed.every((item) => item.num === firstNum)) {
      const order: Record<string, number> = { L: 0, C: 1, R: 2, "": 3 };
      const suffixes = [...new Set(parsed.map((item) => item.side).filter(Boolean))].sort(
        (a, b) => (order[a] ?? 9) - (order[b] ?? 9),
      );
      if (suffixes.length >= 2) {
        return `${firstNum}${suffixes.join("/")}`;
      }
    }
  }
  return [...new Set(idents)].sort().join("/");
}

function hasMismatchedDestination(
  aircraft: Record<string, any>,
  airportIcao: string,
  airportIata: string,
): boolean {
  const dest = aircraft.flightRoute?.destination;
  const destIcao = String(dest?.icao || "").trim().toUpperCase();
  const destIata = String(dest?.iata || "").trim().toUpperCase();
  if (!destIcao && !destIata) return false;

  const targetIcao = airportIcao.trim().toUpperCase();
  const targetIata = airportIata.trim().toUpperCase();
  if (!targetIcao && !targetIata) return false;

  if (targetIcao && destIcao && destIcao === targetIcao) return false;
  if (targetIata && destIata && destIata === targetIata) return false;
  if (targetIata && destIcao && destIcao === targetIata) return false;
  if (targetIcao && destIata && destIata === targetIcao) return false;
  return true;
}

function extractActiveArrivalEnds(
  runwayMap: Record<string, any> | null | undefined,
  activeRunways: ActiveRunwayAnalysis | null | undefined,
): ArrivalEnd[] {
  if (!activeRunways || activeRunways.source !== "traffic" || activeRunways.activeEndKeys.size === 0) {
    return [];
  }
  const runways = Array.isArray(runwayMap?.runways) ? runwayMap.runways : [];
  if (runways.length === 0) return [];

  const rawEnds: ArrivalEnd[] = [];
  for (const runway of runways) {
    const ends = (Array.isArray(runway?.ends) ? runway.ends : []).filter(
      (end: any) => Number.isFinite(Number(end?.lat)) && Number.isFinite(Number(end?.lon)),
    );
    if (ends.length < 2) continue;
    const runwayId = String(runway.id ?? "");
    for (let i = 0; i < 2; i += 1) {
      const end = ends[i];
      const opp = ends[i === 0 ? 1 : 0];
      const ident = String(end.ident ?? "").trim().toUpperCase();
      if (!ident) continue;
      const key = runwayEndKey(runwayId, ident);
      const activity = activeRunways.endsByKey[key];
      if (!activity || !activity.active) continue;
      if (activity.role !== "arrival" && activity.role !== "both") continue;

      const inboundHeadingDeg = bearingDeg(
        Number(end.lat),
        Number(end.lon),
        Number(opp.lat),
        Number(opp.lon),
      );
      rawEnds.push({
        key,
        runwayId,
        ident,
        lat: Number(end.lat),
        lon: Number(end.lon),
        inboundHeadingDeg,
        approachRayDeg: normalizeDeg(inboundHeadingDeg + 180),
        corridorLabel: ident,
        isParallelGrouped: false,
      });
    }
  }

  // Group closely-spaced parallel arrival ends into shared corridors so
  // far-out approaches (> 2 NM) never flicker between e.g. 28L and 28R.
  const visited = new Set<number>();
  for (let i = 0; i < rawEnds.length; i += 1) {
    if (visited.has(i)) continue;
    const groupIndices = [i];
    visited.add(i);
    for (let j = i + 1; j < rawEnds.length; j += 1) {
      if (visited.has(j)) continue;
      const a = rawEnds[i];
      const b = rawEnds[j];
      if (angleDiffDeg(a.inboundHeadingDeg, b.inboundHeadingDeg) > PARALLEL_GROUP_MAX_HDG_DIFF_DEG) {
        continue;
      }
      const proj = projectOntoRayNm(b.lat, b.lon, a.lat, a.lon, a.inboundHeadingDeg);
      if (proj.xteNm <= PARALLEL_GROUP_MAX_LAT_SEP_NM) {
        groupIndices.push(j);
        visited.add(j);
      }
    }
    if (groupIndices.length > 1) {
      const label = formatParallelCorridorLabel(groupIndices.map((idx) => rawEnds[idx].ident));
      for (const idx of groupIndices) {
        rawEnds[idx].corridorLabel = label;
        rawEnds[idx].isParallelGrouped = true;
      }
    }
  }

  return rawEnds;
}

/**
 * Stateful tracker that identifies aircraft physically established on short final
 * (0.2–6.0 NM) for a traffic-confirmed active arrival runway.
 *
 * Guarantees:
 * - Zero ETA fabrication (measured distance, AGL altitude, and ground speed only).
 * - Multi-frame persistence (>= 2 consecutive frames) to prevent single-frame crossings.
 * - Closely spaced parallel runways merge into corridor labels (e.g. "28L/R") beyond 2 NM.
 * - Immediate eviction on go-around climb (>= +300 fpm) or mismatched flight destination.
 */
export class OnFinalTracker {
  private airportKey = "";
  private states = new Map<string, FrameTrackState>();

  reset() {
    this.airportKey = "";
    this.states.clear();
  }

  update({
    airportIcao = "",
    airportIata = "",
    runwayMap,
    activeRunways,
    aircraft = [],
    airportElevationFt = 0,
    nowMs = Date.now(),
  }: {
    airportIcao?: string;
    airportIata?: string;
    runwayMap: Record<string, any> | null | undefined;
    activeRunways: ActiveRunwayAnalysis | null | undefined;
    aircraft?: readonly Record<string, any>[];
    airportElevationFt?: number | null;
    nowMs?: number;
  }): OnFinalAircraftEntry[] {
    const nextAirportKey = String(airportIcao || runwayMap?.airport || "")
      .trim()
      .toUpperCase();
    if (nextAirportKey && nextAirportKey !== this.airportKey) {
      this.reset();
      this.airportKey = nextAirportKey;
    }

    for (const [id, st] of this.states) {
      if (nowMs - st.lastSeenMs > TRACK_STATE_TTL_MS) {
        this.states.delete(id);
      }
    }

    const arrivalEnds = extractActiveArrivalEnds(runwayMap, activeRunways);
    if (arrivalEnds.length === 0 || aircraft.length === 0) {
      return [];
    }

    const elevFt = finiteNumber(airportElevationFt) ?? 0;
    const seenIds = new Set<string>();
    const results: OnFinalAircraftEntry[] = [];

    for (let idx = 0; idx < aircraft.length; idx += 1) {
      const ac = aircraft[idx];
      if (!ac) continue;
      const id = aircraftIdOf(ac, idx);
      seenIds.add(id);

      const prev = this.states.get(id);
      const lat = finiteNumber(ac.lat);
      const lon = finiteNumber(ac.lon);
      const track = finiteNumber(ac.track);
      const rawAlt = ac.altitude ?? ac.alt_baro;
      const onGround = Boolean(ac.onGround) || rawAlt === "ground";
      const altMsl = finiteNumber(rawAlt);
      const altAglFt = altMsl !== null ? Math.max(0, altMsl - elevFt) : null;

      if (onGround || lat === null || lon === null || track === null || altAglFt === null) {
        this.states.delete(id);
        continue;
      }

      // Compute vertical rate (explicit baro/geom rate, fallback to Δalt/Δt)
      let vr = finiteNumber(ac.baroRate ?? ac.baro_rate ?? ac.geomRate ?? ac.geom_rate);
      if (vr === null && prev && nowMs > prev.lastAltMs) {
        const dtSec = (nowMs - prev.lastAltMs) / 1000;
        if (dtSec >= 2 && dtSec <= 30) {
          vr = ((altAglFt - prev.lastAltAglFt) / dtSec) * 60;
        }
      }

      // Immediate eviction on climb / go-around or known mismatched destination
      if (
        (vr !== null && vr >= GO_AROUND_VR_MIN_FPM) ||
        hasMismatchedDestination(ac, airportIcao, airportIata)
      ) {
        this.states.delete(id);
        continue;
      }

      const maxAllowedVr = altAglFt <= LOW_FINAL_ALT_AGL_FT ? LOW_FINAL_VR_MAX_FPM : DESCENT_VR_MAX_FPM;
      const descendingOk = vr !== null && vr <= maxAllowedVr;

      let bestMatch: { end: ArrivalEnd; alongNm: number; xteNm: number; score: number } | null = null;
      if (descendingOk) {
        for (const end of arrivalEnds) {
          if (angleDiffDeg(track, end.inboundHeadingDeg) > MAX_TRACK_ERR_DEG) continue;
          const proj = projectOntoRayNm(lat, lon, end.lat, end.lon, end.approachRayDeg);
          if (proj.alongNm < MIN_FINAL_DIST_NM || proj.alongNm > MAX_FINAL_DIST_NM) continue;
          if (proj.xteNm > MAX_FINAL_XTE_NM) continue;
          if (!isWithinStrictGlideslope(proj.alongNm, altAglFt)) continue;

          const score = proj.xteNm * 10 + proj.alongNm * 0.05;
          if (!bestMatch || score < bestMatch.score) {
            bestMatch = { end, alongNm: proj.alongNm, xteNm: proj.xteNm, score };
          }
        }
      }

      if (!bestMatch) {
        // Keep altitude sample for Δalt/Δt calculation, reset consecutive count
        this.states.set(id, {
          consecutiveFrames: 0,
          lastSeenMs: nowMs,
          lastAltAglFt: altAglFt,
          lastAltMs: nowMs,
        });
        continue;
      }

      const nextCount = (prev?.consecutiveFrames ?? 0) + 1;
      this.states.set(id, {
        consecutiveFrames: nextCount,
        lastSeenMs: nowMs,
        lastAltAglFt: altAglFt,
        lastAltMs: nowMs,
      });

      if (nextCount < REQUIRED_CONSECUTIVE_FRAMES) {
        continue;
      }

      const end = bestMatch.end;
      const useExactParallel =
        !end.isParallelGrouped ||
        (bestMatch.alongNm <= PARALLEL_EXACT_RESOLVE_MAX_DIST_NM &&
          bestMatch.xteNm <= PARALLEL_EXACT_RESOLVE_MAX_XTE_NM);
      const runwayLabel = useExactParallel ? end.ident : end.corridorLabel;
      const gs = finiteNumber(ac.velocity ?? ac.gs ?? ac.speed);
      const aircraftType = String(ac.icaoType || ac.type || "").trim().toUpperCase();

      results.push({
        id,
        callsign: aircraftCallsignOf(ac),
        aircraftType,
        runwayLabel,
        runwayKey: end.key,
        distanceNm: Number(bestMatch.alongNm.toFixed(1)),
        altitudeAglFt: Math.round(altAglFt),
        groundSpeedKt: gs !== null ? Math.round(gs) : null,
        verticalRateFpm: vr !== null ? Math.round(vr) : null,
        aircraft: ac,
      });
    }

    for (const id of [...this.states.keys()]) {
      if (!seenIds.has(id)) {
        const st = this.states.get(id);
        if (st && nowMs - st.lastSeenMs > TRACK_STATE_TTL_MS) {
          this.states.delete(id);
        }
      }
    }

    results.sort((a, b) => {
      if (a.distanceNm !== b.distanceNm) return a.distanceNm - b.distanceNm;
      return a.callsign.localeCompare(b.callsign);
    });

    return results;
  }
}
