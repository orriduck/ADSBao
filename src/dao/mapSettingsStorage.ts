import {
  DEFAULT_MAP_SETTINGS,
  DEFAULT_MAP_SETTINGS_DEVICE,
  normalizeMapSettings,
} from "@/models/airport/mapSettingsModel";

export const MAP_SETTINGS_STORAGE_KEY = "adsbao:airport-map-settings:v1";
const LEGACY_MOBILE_STORAGE_KEY = `${MAP_SETTINGS_STORAGE_KEY}:mobile`;

function parseStoredValue(raw: string | null) {
  if (!raw) return null;
  try {
    return normalizeMapSettings(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function readStoredMapSettings(_device: unknown = DEFAULT_MAP_SETTINGS_DEVICE) {
  if (typeof window === "undefined") return null;
  try {
    const primary = parseStoredValue(
      window.localStorage.getItem(MAP_SETTINGS_STORAGE_KEY),
    );
    if (primary) return primary;
    // Migrate legacy mobile-split records transparently into the unified key.
    const legacyMobile = parseStoredValue(
      window.localStorage.getItem(LEGACY_MOBILE_STORAGE_KEY),
    );
    if (legacyMobile) {
      try {
        window.localStorage.setItem(
          MAP_SETTINGS_STORAGE_KEY,
          JSON.stringify(legacyMobile),
        );
      } catch {
        // Ignore storage write failure during migration; read still succeeds.
      }
      return legacyMobile;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeStoredMapSettings(
  settings = DEFAULT_MAP_SETTINGS,
  _device: unknown = DEFAULT_MAP_SETTINGS_DEVICE,
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      MAP_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalizeMapSettings(settings)),
    );
  } catch {
    // Browser storage can be unavailable; the current in-memory settings still apply.
  }
}
