import assert from "node:assert/strict";

import {
  MAP_LAYER_KEYS,
  MAP_MODE_IDS,
  mapSettingsToExplorerLayers,
  normalizeMapSettings,
} from "@/models/airport/mapSettingsModel";
import {
  readStoredMapSettings,
  writeStoredMapSettings,
} from "@/dao/mapSettingsStorage";
import { test } from "vitest";

test("mapSettingsStorage", async () => {
  const originalWindow = (globalThis as any).window;
  const store = new Map<string, string>();

  (globalThis as any).window = {
    localStorage: {
      getItem(key: string) {
        return store.get(key) || null;
      },
      setItem(key: string, value: string) {
        store.set(key, value);
      },
    },
  };

  try {
    writeStoredMapSettings(
      {
        selectedMode: "immersive",
        baseMode: "immersive",
        hasSelectedMode: true,
      },
    );

    assert.equal(
      normalizeMapSettings(readStoredMapSettings() || {}).selectedMode,
      MAP_MODE_IDS.CUSTOM,
      "cache should migrate legacy immersive settings to custom defaults",
    );

    writeStoredMapSettings(
      {
        selectedMode: MAP_MODE_IDS.RADIO,
        baseMode: MAP_MODE_IDS.RADIO,
        hasSelectedMode: true,
      },
      "mobile",
    );

    assert.equal(
      normalizeMapSettings(readStoredMapSettings("mobile") || {}).selectedMode,
      MAP_MODE_IDS.RADIO,
      "mobile settings should be stored separately from desktop settings",
    );
    assert.equal(
      normalizeMapSettings(readStoredMapSettings("desktop") || {}).selectedMode,
      MAP_MODE_IDS.CUSTOM,
      "desktop settings should keep the legacy storage key",
    );

    const everySheetSetting = {
      selectedMode: MAP_MODE_IDS.CUSTOM,
      baseMode: MAP_MODE_IDS.CUSTOM,
      layerOverrides: {
        [MAP_LAYER_KEYS.MAP_LABELS]: "all",
        [MAP_LAYER_KEYS.APPROACH_BEAMS]: false,
        [MAP_LAYER_KEYS.NAVAID_MARKERS]: true,
        [MAP_LAYER_KEYS.REPORTING_POINTS]: true,
        [MAP_LAYER_KEYS.AIRSPACES]: "all",
        [MAP_LAYER_KEYS.SHOW_CALLSIGNS]: true,
        [MAP_LAYER_KEYS.ATMOSPHERIC_HAZE]: false,
        [MAP_LAYER_KEYS.USER_LOCATION]: true,
      },
      baseLayer: "terrain",
      audioEnabled: false,
      hasSelectedMode: false,
      updatedAt: "2026-12-05T00:00:00.000Z",
    };
    writeStoredMapSettings(everySheetSetting);
    assert.deepEqual(
      readStoredMapSettings(),
      everySheetSetting,
      "every settings-sheet value should survive a save and reload",
    );

    store.set(
      "adsbao:airport-map-settings:v1",
      JSON.stringify({
        ...everySheetSetting,
        baseLayer: "satellite",
        futureField: { nested: true },
        layerOverrides: {
          ...everySheetSetting.layerOverrides,
          [MAP_LAYER_KEYS.AIRSPACES]: "yes",
          retiredLayer: true,
        },
      }),
    );
    const migrated = readStoredMapSettings();
    assert.equal(migrated?.baseLayer, "standard");
    assert.equal(
      MAP_LAYER_KEYS.AIRSPACES in (migrated?.layerOverrides || {}),
      false,
      "an invalid layer value should fall back to its own default",
    );
    const migratedLayers = mapSettingsToExplorerLayers(migrated || {});
    assert.equal(migratedLayers.airspaceLevel, "airport");
    assert.equal(
      migratedLayers.showCallsigns,
      true,
      "unknown or invalid fields should not reset the other stored settings",
    );
    assert.equal(migratedLayers.showAtmosphericHaze, false);
    assert.equal(migratedLayers.mapLabelLevel, "all");

    store.set(
      "adsbao:airport-map-settings:v1",
      JSON.stringify({ layerOverrides: { [MAP_LAYER_KEYS.AIRSPACES]: "off" } }),
    );
    const olderRecord = mapSettingsToExplorerLayers(readStoredMapSettings() || {});
    assert.equal(olderRecord.showAirspaces, false);
    assert.equal(
      olderRecord.showAtmosphericHaze,
      true,
      "a record saved before a setting existed should use that setting's default",
    );

    store.set("adsbao:airport-map-settings:v1", "{not json");
    assert.equal(readStoredMapSettings(), null);
  } finally {
    if (typeof originalWindow === "undefined") {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = originalWindow;
    }
  }

  console.log("mapSettingsStorage.test.ts ok");
});
