// Active runway inference model with sliding-window multi-aircraft consensus.
//
// Combines:
//   1. AGL glideslope + descent-rate arrival consensus (>= 2 distinct aircraft in
//      window, or 1 aircraft tightly established on ILS/short final)
//   2. Ground-to-air liftoff transition + tight initial-climb departure consensus
//      (>= 2 distinct aircraft in window, or 1 confirmed liftoff < 900 ft AGL)
//   3. 12-minute sliding memory with opposing-end conflict resolution so active
//      runways stay rock-steady between arrivals/departures without flickering
//   4. Vertical rate from baroRate -> geomRate -> Δalt/Δt so transponders that
//      omit baro_rate are never dropped
//   5. No blind METAR wind guessing: if no live traffic confirms an active
//      runway yet, return source = "none" instead of drawing misleading guides.

const EARTH_RADIUS_NM = 3440.065;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const EVIDENCE_WINDOW_MS = 12 * 60_000;
const AIRCRAFT_STATE_TTL_MS = 3 * 60_000;

const ARRIVAL_MAX_DIST_NM = 16;
const ARRIVAL_MAX_XTE_NM = 0.75;
const ARRIVAL_MAX_HDG_ERR_DEG = 16;
const ARRIVAL_MAX_ALT_AGL_FT = 6000;
const GLIDESLOPE_FT_PER_NM = 318;

const SHORT_FINAL_MAX_DIST_NM = 7.5;
const SHORT_FINAL_MAX_ALT_AGL_FT = 2800;
const SHORT_FINAL_MAX_XTE_NM = 0.25;
const SHORT_FINAL_MAX_HDG_ERR_DEG = 10;
const SHORT_FINAL_MAX_VR_FPM = -250;
const MAX_ARRIVAL_TAILWIND_KT = 12;

const DEPARTURE_MAX_DIST_NM = 3.0;
const DEPARTURE_MAX_XTE_NM = 0.3;
const DEPARTURE_MAX_HDG_ERR_DEG = 14;
const DEPARTURE_MIN_VR_FPM = 400;
const DEPARTURE_MAX_ALT_AGL_FT = 2400;
const MAX_DEPARTURE_TAILWIND_KT = 8;

const LIFTOFF_MAX_DIST_NM = 1.6;
const LIFTOFF_MAX_ALT_AGL_FT = 900;
const LIFTOFF_MAX_XTE_NM = 0.2;

const MIN_WIND_SPEED_KT = 3;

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

function aircraftIdentityKey(ac: Record<string, any>, fallbackIndex: number): string {
  const raw = ac.icao24 || ac.hex || ac.id || ac.callsign || ac.flight;
  return raw ? String(raw).trim().toUpperCase() : `anon-${fallbackIndex}`;
}

function isWithinGlideslopeAgl(alongNm: number, altAglFt: number): boolean {
  if (altAglFt < 80 || altAglFt > ARRIVAL_MAX_ALT_AGL_FT) return false;
  const expectedAgl = alongNm * GLIDESLOPE_FT_PER_NM;
  const minAgl = Math.max(80, expectedAgl * 0.42 - 300);
  const maxAgl = expectedAgl * 1.6 + 1100;
  return altAglFt >= minAgl && altAglFt <= maxAgl;
}

export function runwayEndKey(runwayId: unknown, ident: unknown): string {
  return `${String(runwayId ?? "")}:${String(ident ?? "").trim().toUpperCase()}`;
}

type AircraftHistoryEntry = {
  onGround: boolean;
  altAglFt: number;
  lastSeenMs: number;
};

type EvidenceEntry = {
  lastSeenMs: number;
  weight: number;
  strong: boolean; // short-final (<3.5NM) for arrival, or liftoff (<900ft AGL / ground->air) for departure
};

type RunwayEndEvidence = {
  arrivals: Map<string, EvidenceEntry>;
  departures: Map<string, EvidenceEntry>;
};

export class ActiveRunwayTracker {
  private airportKey = "";
  private aircraftHistory = new Map<string, AircraftHistoryEntry>();
  private evidenceByEnd = new Map<string, RunwayEndEvidence>();
  private lastActiveEndKeys = new Set<string>();

  reset() {
    this.airportKey = "";
    this.aircraftHistory.clear();
    this.evidenceByEnd.clear();
    this.lastActiveEndKeys.clear();
  }

  private getOrCreateEvidence(endKey: string): RunwayEndEvidence {
    let bucket = this.evidenceByEnd.get(endKey);
    if (!bucket) {
      bucket = { arrivals: new Map(), departures: new Map() };
      this.evidenceByEnd.set(endKey, bucket);
    }
    return bucket;
  }

  private pruneStale(nowMs: number) {
    for (const [id, entry] of this.aircraftHistory) {
      if (nowMs - entry.lastSeenMs > AIRCRAFT_STATE_TTL_MS) {
        this.aircraftHistory.delete(id);
      }
    }
    for (const bucket of this.evidenceByEnd.values()) {
      for (const [id, ev] of bucket.arrivals) {
        if (nowMs - ev.lastSeenMs > EVIDENCE_WINDOW_MS) bucket.arrivals.delete(id);
      }
      for (const [id, ev] of bucket.departures) {
        if (nowMs - ev.lastSeenMs > EVIDENCE_WINDOW_MS) bucket.departures.delete(id);
      }
    }
  }

  update({
    runwayMap,
    aircraft = [],
    metar = null,
    airportElevationFt = 0,
    nowMs = Date.now(),
  }: {
    runwayMap: Record<string, any> | null | undefined;
    aircraft?: readonly Record<string, any>[];
    metar?: Record<string, any> | null;
    airportElevationFt?: number | null;
    nowMs?: number;
  }): ActiveRunwayAnalysis {
    const runways = Array.isArray(runwayMap?.runways) ? runwayMap.runways : [];
    const endsByKey: Record<string, RunwayEndActivity> = {};
    const activeRunwayIds = new Set<string>();
    const activeEndKeys = new Set<string>();

    const nextAirportKey = String(runwayMap?.airport || "");
    if (nextAirportKey && nextAirportKey !== this.airportKey) {
      this.reset();
      this.airportKey = nextAirportKey;
    }

    if (!runways.length) {
      return {
        endsByKey,
        activeRunwayIds,
        activeEndKeys,
        signature: "empty",
        source: "none",
      };
    }

    this.pruneStale(nowMs);

    const elevFt = Number.isFinite(Number(airportElevationFt))
      ? Number(airportElevationFt)
      : 0;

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
      inboundHeadingDeg: number;
      approachRayDeg: number;
      lengthNm: number;
      headwindKt: number | null;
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
        });
      }
    }

    // Ingest current aircraft frame into sliding-window evidence
    for (let idx = 0; idx < aircraft.length; idx += 1) {
      const ac = aircraft[idx];
      if (!ac) continue;
      const acId = aircraftIdentityKey(ac, idx);
      const lat = Number(ac.lat);
      const lon = Number(ac.lon);
      const track = Number(ac.track);
      const rawAlt = ac.altitude ?? ac.alt_baro;
      const onGround = Boolean(ac.onGround) || rawAlt === "ground";
      const altMsl = Number(rawAlt);
      const altAglFt = Number.isFinite(altMsl) ? Math.max(0, altMsl - elevFt) : 0;
      const rawBaroRate = ac.baroRate ?? ac.baro_rate;
      const rawGeomRate = ac.geomRate ?? ac.geom_rate;
      const prev = this.aircraftHistory.get(acId);

      let vr: number | null = null;
      if (
        rawBaroRate !== null &&
        rawBaroRate !== undefined &&
        rawBaroRate !== "" &&
        Number.isFinite(Number(rawBaroRate))
      ) {
        vr = Number(rawBaroRate);
      } else if (
        rawGeomRate !== null &&
        rawGeomRate !== undefined &&
        rawGeomRate !== "" &&
        Number.isFinite(Number(rawGeomRate))
      ) {
        vr = Number(rawGeomRate);
      } else if (prev && !prev.onGround && !onGround && nowMs > prev.lastSeenMs) {
        const dtSec = (nowMs - prev.lastSeenMs) / 1000;
        if (dtSec >= 2 && dtSec <= 45) {
          vr = ((altAglFt - prev.altAglFt) / dtSec) * 60;
        }
      }

      const liftoffTransition = Boolean(
        !onGround &&
          prev &&
          (prev.onGround || (prev.altAglFt <= 250 && altAglFt > 250)) &&
          vr !== null &&
          vr >= DEPARTURE_MIN_VR_FPM,
      );

      this.aircraftHistory.set(acId, {
        onGround,
        altAglFt,
        lastSeenMs: nowMs,
      });

      if (
        onGround ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon) ||
        !Number.isFinite(track) ||
        !Number.isFinite(altMsl) ||
        altAglFt < 80
      ) {
        continue;
      }

      let bestArrival: { candidate: EndCandidate; weight: number; strong: boolean } | null = null;
      let bestDeparture: { candidate: EndCandidate; weight: number; strong: boolean } | null = null;

      for (const c of candidates) {
        // 1. Arrival glideslope + descent check
        if (
          vr !== null &&
          altAglFt <= ARRIVAL_MAX_ALT_AGL_FT &&
          (c.headwindKt === null || c.headwindKt >= -MAX_ARRIVAL_TAILWIND_KT) &&
          ((vr <= -180 && vr >= -2400) || (altAglFt <= 1400 && vr <= -80))
        ) {
          const hdgErr = angleDiffDeg(track, c.inboundHeadingDeg);
          if (hdgErr <= ARRIVAL_MAX_HDG_ERR_DEG) {
            const { alongNm, xteNm } = projectOntoRayNm(lat, lon, c.lat, c.lon, c.approachRayDeg);
            if (
              alongNm >= 0.2 &&
              alongNm <= ARRIVAL_MAX_DIST_NM &&
              xteNm <= ARRIVAL_MAX_XTE_NM &&
              isWithinGlideslopeAgl(alongNm, altAglFt)
            ) {
              const strong =
                alongNm <= SHORT_FINAL_MAX_DIST_NM &&
                altAglFt <= SHORT_FINAL_MAX_ALT_AGL_FT &&
                xteNm <= SHORT_FINAL_MAX_XTE_NM &&
                hdgErr <= SHORT_FINAL_MAX_HDG_ERR_DEG &&
                (vr <= SHORT_FINAL_MAX_VR_FPM || (alongNm <= 3.5 && altAglFt <= 1400 && vr <= -80));
              const weight =
                (1 - xteNm / ARRIVAL_MAX_XTE_NM) * 0.55 +
                (1 - hdgErr / ARRIVAL_MAX_HDG_ERR_DEG) * 0.25 +
                (1 - alongNm / ARRIVAL_MAX_DIST_NM) * 0.2 +
                (strong ? 0.5 : 0);
              if (!bestArrival || weight > bestArrival.weight) {
                bestArrival = { candidate: c, weight, strong };
              }
            }
          }
        }

        // 2. Departure initial-climb / liftoff check (reject strong tailwind runways)
        if (
          vr !== null &&
          altAglFt <= DEPARTURE_MAX_ALT_AGL_FT &&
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
            if (
              alongNm >= 0.05 &&
              alongNm <= DEPARTURE_MAX_DIST_NM &&
              xteNm <= DEPARTURE_MAX_XTE_NM
            ) {
              const strong =
                liftoffTransition ||
                (alongNm <= LIFTOFF_MAX_DIST_NM &&
                  altAglFt <= LIFTOFF_MAX_ALT_AGL_FT &&
                  xteNm <= LIFTOFF_MAX_XTE_NM);
              const weight =
                (1 - xteNm / DEPARTURE_MAX_XTE_NM) * 0.55 +
                (1 - hdgErr / DEPARTURE_MAX_HDG_ERR_DEG) * 0.25 +
                (1 - alongNm / DEPARTURE_MAX_DIST_NM) * 0.2 +
                (strong ? 0.6 : 0);
              if (!bestDeparture || weight > bestDeparture.weight) {
                bestDeparture = { candidate: c, weight, strong };
              }
            }
          }
        }
      }

      if (bestArrival) {
        const bucket = this.getOrCreateEvidence(bestArrival.candidate.key);
        const existing = bucket.arrivals.get(acId);
        bucket.arrivals.set(acId, {
          lastSeenMs: nowMs,
          weight: Math.max(existing?.weight ?? 0, bestArrival.weight),
          strong: Boolean(existing?.strong || bestArrival.strong),
        });
      } else if (bestDeparture) {
        const bucket = this.getOrCreateEvidence(bestDeparture.candidate.key);
        const existing = bucket.departures.get(acId);
        bucket.departures.set(acId, {
          lastSeenMs: nowMs,
          weight: Math.max(existing?.weight ?? 0, bestDeparture.weight),
          strong: Boolean(existing?.strong || bestDeparture.strong),
        });
      }
    }

    // Aggregate sliding-window consensus per candidate end
    const arrivalStats = new Map<
      string,
      { count: number; strongCount: number; score: number }
    >();
    const departureStats = new Map<
      string,
      { count: number; strongCount: number; score: number }
    >();

    for (const c of candidates) {
      const bucket = this.evidenceByEnd.get(c.key);
      if (!bucket) continue;
      if (bucket.arrivals.size > 0) {
        let score = 0;
        let strongCount = 0;
        for (const ev of bucket.arrivals.values()) {
          const decay = Math.max(0.25, 1 - (nowMs - ev.lastSeenMs) / EVIDENCE_WINDOW_MS);
          score += ev.weight * decay;
          if (ev.strong) strongCount += 1;
        }
        // Small hysteresis bonus for already-active ends
        if (this.lastActiveEndKeys.has(c.key)) score += 0.25;
        arrivalStats.set(c.key, { count: bucket.arrivals.size, strongCount, score });
      }
      if (bucket.departures.size > 0) {
        let score = 0;
        let strongCount = 0;
        for (const ev of bucket.departures.values()) {
          const decay = Math.max(0.25, 1 - (nowMs - ev.lastSeenMs) / EVIDENCE_WINDOW_MS);
          score += ev.weight * decay;
          if (ev.strong) strongCount += 1;
        }
        if (this.lastActiveEndKeys.has(c.key)) score += 0.25;
        departureStats.set(c.key, { count: bucket.departures.size, strongCount, score });
      }
    }

    // Consensus threshold: >= 2 distinct aircraft in window, OR >= 1 strong
    // (tight short final / confirmed liftoff).
    const confirmedArrivals = candidates
      .filter((c) => {
        const st = arrivalStats.get(c.key);
        return Boolean(st && (st.count >= 2 || st.strongCount >= 1));
      })
      .sort((a, b) => (arrivalStats.get(b.key)?.score ?? 0) - (arrivalStats.get(a.key)?.score ?? 0));

    const confirmedDepartures = candidates
      .filter((c) => {
        const st = departureStats.get(c.key);
        return Boolean(st && (st.count >= 2 || st.strongCount >= 1));
      })
      .sort(
        (a, b) =>
          (departureStats.get(b.key)?.score ?? 0) - (departureStats.get(a.key)?.score ?? 0),
      );

    let source: "traffic" | "wind" | "none" = "none";
    const confirmedArrivalKeys = new Set<string>();
    const confirmedDepartureKeys = new Set<string>();

    if (confirmedArrivals.length > 0 || confirmedDepartures.length > 0) {
      source = "traffic";
      for (const c of confirmedArrivals) {
        if (confirmedArrivalKeys.size >= 2) break;
        // Avoid opposing ends of the same runway
        if (activeRunwayIds.has(c.runwayId) && !activeEndKeys.has(c.key)) continue;
        activeEndKeys.add(c.key);
        activeRunwayIds.add(c.runwayId);
        confirmedArrivalKeys.add(c.key);
      }
      for (const c of confirmedDepartures) {
        if (confirmedDepartureKeys.size >= 2) break;
        if (activeRunwayIds.has(c.runwayId) && !activeEndKeys.has(c.key)) continue;
        activeEndKeys.add(c.key);
        activeRunwayIds.add(c.runwayId);
        confirmedDepartureKeys.add(c.key);
      }
    }

    this.lastActiveEndKeys = new Set(activeEndKeys);

    for (const c of candidates) {
      const isActive = activeEndKeys.has(c.key);
      const isArr = confirmedArrivalKeys.has(c.key);
      const isDep = confirmedDepartureKeys.has(c.key);
      let role: ActiveRunwayRole = "standby";
      if (isActive) {
        if (isArr && isDep) role = "both";
        else if (isArr) role = "arrival";
        else if (isDep) role = "departure";
        else role = "wind";
      }
      endsByKey[c.key] = {
        runwayId: c.runwayId,
        ident: c.ident,
        active: isActive,
        role,
        arrivalCount: arrivalStats.get(c.key)?.count ?? 0,
        departureCount: departureStats.get(c.key)?.count ?? 0,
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
}

/** Stateless convenience wrapper for one-shot evaluation / unit tests. */
export function resolveActiveRunways(params: {
  runwayMap: Record<string, any> | null | undefined;
  aircraft?: readonly Record<string, any>[];
  metar?: Record<string, any> | null;
  airportElevationFt?: number | null;
  nowMs?: number;
}): ActiveRunwayAnalysis {
  return new ActiveRunwayTracker().update(params);
}
