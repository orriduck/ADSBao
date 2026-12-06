// QNH barometric altitude correction for low-altitude ADS-B traffic.
//
// Transponders broadcast `alt_baro` referenced to standard pressure
// (29.92 inHg / 1013.25 hPa). Below transition altitude (18,000 ft), high
// local barometric pressure makes raw `alt_baro` read hundreds of feet low
// (even negative near sea-level runways). When a local airport METAR altimeter
// setting is available, we adjust barometric altitude to local QNH; when no
// METAR is available, we keep the raw reading and flag it as `uncorrectedBaro`
// so the UI can mark it with `*` and a subtle footnote.

export const STANDARD_ALTIMETER_INHG = 29.92;
export const BARO_CORRECTION_MAX_FT = 18_000;
const HPA_PER_INHG = 33.8638866667;
const FT_PER_INHG = 1000;
const MODE_S_ALTITUDE_STEP_FT = 25;

export interface ResolvedDisplayAltitude {
  altitudeFt: number | null;
  corrected: boolean;
  uncorrectedBaro: boolean;
}

/**
 * Normalizes a METAR altimeter value (either hPa like 1018.3 or inHg like
 * 30.08) into inches of mercury, or null if absent / out of physical bounds.
 */
export function normalizeAltimeterInHg(rawAltim: unknown): number | null {
  if (rawAltim == null || rawAltim === "") return null;
  const numeric = Number(rawAltim);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const inHg = numeric > 100 ? numeric / HPA_PER_INHG : numeric;
  if (inHg < 25 || inHg > 33) return null;
  return inHg;
}

/**
 * Resolves the display altitude (in feet) for an aircraft given the active
 * airport's QNH altimeter setting (inHg), if available.
 */
export function resolveDisplayAltitude(
  aircraft: Record<string, any> | null | undefined,
  altimInHg: number | null | undefined,
): ResolvedDisplayAltitude {
  if (!aircraft || aircraft.onGround) {
    return { altitudeFt: null, corrected: false, uncorrectedBaro: false };
  }

  const rawAlt = Number(aircraft.altitude);
  if (!Number.isFinite(rawAlt)) {
    return { altitudeFt: null, corrected: false, uncorrectedBaro: false };
  }

  // Above transition altitude (FL180+), standard 29.92 inHg IS the reference.
  if (rawAlt >= BARO_CORRECTION_MAX_FT) {
    return { altitudeFt: rawAlt, corrected: false, uncorrectedBaro: false };
  }

  // If the feed only supplied GPS geometric altitude (`alt_geom`) with no
  // barometric value, do not apply a barometric QNH offset.
  const hasBaro =
    aircraft.alt_baro != null && Number.isFinite(Number(aircraft.alt_baro));
  const hasGeomOnly =
    !hasBaro &&
    aircraft.alt_geom != null &&
    Number.isFinite(Number(aircraft.alt_geom));
  if (hasGeomOnly) {
    return { altitudeFt: rawAlt, corrected: false, uncorrectedBaro: false };
  }

  const qnh =
    typeof altimInHg === "number" && Number.isFinite(altimInHg)
      ? altimInHg
      : null;

  if (qnh == null) {
    return { altitudeFt: rawAlt, corrected: false, uncorrectedBaro: true };
  }

  const deltaFt = (qnh - STANDARD_ALTIMETER_INHG) * FT_PER_INHG;
  const correctedFt =
    Math.round((rawAlt + deltaFt) / MODE_S_ALTITUDE_STEP_FT) *
    MODE_S_ALTITUDE_STEP_FT;

  return {
    altitudeFt: correctedFt,
    corrected: true,
    uncorrectedBaro: false,
  };
}
