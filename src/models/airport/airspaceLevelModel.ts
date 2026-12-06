export const AIRSPACE_LEVEL_IDS = Object.freeze({
  OFF: "off",
  AIRPORT: "airport",
  ALL: "all",
} as const);

export type AirspaceLevel =
  (typeof AIRSPACE_LEVEL_IDS)[keyof typeof AIRSPACE_LEVEL_IDS];

export const AIRSPACE_LEVEL_OPTIONS = Object.freeze([
  AIRSPACE_LEVEL_IDS.OFF,
  AIRSPACE_LEVEL_IDS.AIRPORT,
  AIRSPACE_LEVEL_IDS.ALL,
]);

const AIRSPACE_LEVEL_SET = new Set<string>(AIRSPACE_LEVEL_OPTIONS);

export const DEFAULT_AIRSPACE_LEVEL = AIRSPACE_LEVEL_IDS.AIRPORT;

export function isKnownAirspaceLevel(value: unknown): value is AirspaceLevel {
  return typeof value === "string" && AIRSPACE_LEVEL_SET.has(value);
}

export function normalizeAirspaceLevel(value: unknown): AirspaceLevel {
  return isKnownAirspaceLevel(value) ? value : DEFAULT_AIRSPACE_LEVEL;
}

export function getAirspaceLevelIndex(value: unknown) {
  return AIRSPACE_LEVEL_OPTIONS.indexOf(normalizeAirspaceLevel(value));
}

export function getAirspaceLevelAtIndex(value: unknown): AirspaceLevel {
  const numeric = Number(value);
  const index = Number.isFinite(numeric)
    ? Math.max(0, Math.min(AIRSPACE_LEVEL_OPTIONS.length - 1, Math.round(numeric)))
    : 0;
  return AIRSPACE_LEVEL_OPTIONS[index];
}
