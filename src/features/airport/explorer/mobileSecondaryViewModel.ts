import {
  airportCityName,
  airportDisplayCodeLine,
  airportDisplayName,
  cleanAirportCode,
} from "@/utils/airport";
import { normalizeHeadingDeg, signedBearingDelta } from "@/utils/math";
import {
  formatBearingDeg,
  formatGroundSpeed,
  type GroundSpeedUnit,
} from "@/utils/units";

export const MOBILE_SECONDARY_SHEET_DEFAULT_SNAP = 0.48;
export const MOBILE_SECONDARY_SHEET_EXPANDED_SNAP = 0.82;
export const MOBILE_SECONDARY_SHEET_SNAP_POINTS = Object.freeze([
  MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
  MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
]) as readonly [number, number];

const KEYBOARD_OPEN_THRESHOLD_PX = 64;
const MIN_VISIBLE_SHEET_HEIGHT_PX = 220;

export type MobilePrimaryPillMode = "airport" | "nearMe" | "flight";

export type MobilePrimaryPillSummary = {
  mode: MobilePrimaryPillMode;
  code: string;
  subtitle: string;
  count: number | null;
  trailingMetric: string;
};

type NearMePillMotion = {
  speed: string | null;
  heading: string | null;
  headingDeg: number | null;
};

// The user's own GPS speed and heading for the here-mode pill. A missing or
// unusable reading is null so the pill shows a dash, never a made-up number.
export function resolveNearMePillMotion({
  speedMps,
  headingDeg,
  speedUnit,
}: {
  speedMps: unknown;
  headingDeg: unknown;
  speedUnit: GroundSpeedUnit;
}): NearMePillMotion {
  const speed = formatGroundSpeed(speedMps, speedUnit);
  const bearing = formatBearingDeg(headingDeg);
  return {
    speed: speed ? `${speed.value} ${speed.unit}` : null,
    heading: bearing ? `${bearing}°` : null,
    headingDeg: bearing ? normalizeHeadingDeg(headingDeg) : null,
  };
}

// The pill's heading arrow turns with a CSS transition. Keep its rotation
// continuous (350° → 370°, not → 10°) so a turn through north rotates the short
// way instead of spinning back around.
export function unwrapHeadingRotation(
  previousRotation: number | null,
  headingDeg: number | null,
): number | null {
  if (headingDeg == null) return null;
  if (previousRotation == null) return headingDeg;
  return previousRotation + signedBearingDelta(previousRotation, headingDeg);
}

export function resolveMobilePrimaryPillSummary({
  mode = "airport",
  icao = "",
  iata = "",
  name = "",
  localizedName = "",
  city = "",
  locale = "en",
  aircraftCount = 0,
  nearMeBadge = "",
  nearMeTitle = "",
  callsign = "",
  routeLabel = "",
  typeLabel = "",
  altitudeLabel = "",
}: {
  mode?: MobilePrimaryPillMode;
  icao?: string;
  iata?: string;
  name?: string;
  localizedName?: string;
  city?: string;
  locale?: string;
  aircraftCount?: number | null;
  nearMeBadge?: string;
  nearMeTitle?: string;
  callsign?: string;
  routeLabel?: string;
  typeLabel?: string;
  altitudeLabel?: string;
} = {}): MobilePrimaryPillSummary {
  const normalizedCount = Math.max(0, Math.round(Number(aircraftCount) || 0));

  if (mode === "flight") {
    const cleanCallsign = String(callsign || "").trim().toUpperCase() || "—";
    const subtitle =
      String(routeLabel || "").trim() || String(typeLabel || "").trim();
    return {
      mode: "flight",
      code: cleanCallsign,
      subtitle,
      count: null,
      trailingMetric: String(altitudeLabel || "").trim(),
    };
  }

  if (mode === "nearMe") {
    const code = String(nearMeBadge || "").trim() || "HERE";
    const rawSubtitle = String(nearMeTitle || "").trim();
    const subtitle =
      rawSubtitle && rawSubtitle.toLowerCase() !== code.toLowerCase()
        ? rawSubtitle
        : "";
    return {
      mode: "nearMe",
      code,
      subtitle,
      count: normalizedCount,
      trailingMetric: "",
    };
  }

  const displayIcao = cleanAirportCode(icao);
  const displayIata = cleanAirportCode(iata);
  const code =
    airportDisplayCodeLine({ icao: displayIcao, iata: displayIata }) ||
    displayIcao ||
    "—";
  const cityText = airportCityName(city, locale);
  const fullName = airportDisplayName(
    { icao: displayIcao, iata: displayIata, name, localizedName },
    locale,
  );
  const candidateSubtitle = cityText || fullName;
  const subtitle =
    candidateSubtitle &&
    candidateSubtitle !== code &&
    candidateSubtitle !== displayIcao
      ? candidateSubtitle
      : "";

  return {
    mode: "airport",
    code,
    subtitle,
    count: normalizedCount,
    trailingMetric: "",
  };
}

export function resolveMobileSecondarySheetViewportMetrics({
  innerHeight = 844,
  visualViewportHeight = innerHeight,
  visualViewportOffsetTop = 0,
  activeSnapPoint = MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
}: {
  innerHeight?: number;
  visualViewportHeight?: number;
  visualViewportOffsetTop?: number;
  activeSnapPoint?: number | string | null;
} = {}) {
  const safeInnerHeight = Math.max(320, Number(innerHeight) || 844);
  const safeVisualHeight =
    Number(visualViewportHeight) > 0
      ? Number(visualViewportHeight)
      : safeInnerHeight;
  const safeOffsetTop = Math.max(0, Number(visualViewportOffsetTop) || 0);
  const rawInset = Math.max(
    0,
    Math.round(safeInnerHeight - safeVisualHeight - safeOffsetTop),
  );
  const keyboardOpen = rawInset >= KEYBOARD_OPEN_THRESHOLD_PX;
  const keyboardInsetPx = keyboardOpen ? rawInset : 0;

  const parsedSnap =
    typeof activeSnapPoint === "number"
      ? activeSnapPoint
      : String(activeSnapPoint) === String(MOBILE_SECONDARY_SHEET_EXPANDED_SNAP)
        ? MOBILE_SECONDARY_SHEET_EXPANDED_SNAP
        : MOBILE_SECONDARY_SHEET_DEFAULT_SNAP;
  const clampedSnap = Math.min(
    MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
    Math.max(MOBILE_SECONDARY_SHEET_DEFAULT_SNAP, parsedSnap),
  );
  const effectiveSnapPoint = keyboardOpen
    ? MOBILE_SECONDARY_SHEET_EXPANDED_SNAP
    : clampedSnap;
  const visibleSheetHeightPx = Math.max(
    MIN_VISIBLE_SHEET_HEIGHT_PX,
    Math.round(effectiveSnapPoint * safeInnerHeight - keyboardInsetPx),
  );

  return {
    keyboardOpen,
    keyboardInsetPx,
    effectiveSnapPoint,
    visibleSheetHeightPx,
  };
}

export function resolveMobileSheetSelectionTransition(
  kind: "aircraft" | "airport" | "spot",
  id: unknown,
) {
  const normalizedId = String(id || "").trim();
  if (!normalizedId) {
    return {
      id: "",
      closeSheet: false,
    };
  }
  return {
    kind,
    id: kind === "airport" ? normalizedId.toUpperCase() : normalizedId,
    closeSheet: true,
  };
}
