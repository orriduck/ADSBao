import assert from "node:assert/strict";

import { DEFAULT_UNIT_PREFERENCES } from "@/models/app/unitPreferencesModel";
import { DEFAULT_NOTIFICATION_PREFERENCES } from "@/models/notifications/notificationPreferencesModel";
import {
  DEFAULT_MAP_SETTINGS,
  MAP_LAYER_KEYS,
  buildCustomMapSettings,
  mapSettingsToExplorerLayers,
  normalizeMapSettings,
} from "@/models/airport/mapSettingsModel";
import {
  EMPTY_SETTINGS_SHEET_DRAFTS,
  editSettingsSheetDraft,
  resolveSettingsSheetDrafts,
} from "@/models/airport/mapSettingsSheetDrafts";
import { test } from "vitest";

test("mapSettingsSheetDrafts", async () => {
  const defaults = {
    map: normalizeMapSettings(DEFAULT_MAP_SETTINGS),
    units: DEFAULT_UNIT_PREFERENCES,
    notifications: DEFAULT_NOTIFICATION_PREFERENCES,
  };

  const hydrated = {
    map: normalizeMapSettings({
      layerOverrides: {
        [MAP_LAYER_KEYS.AIRSPACES]: "all",
        [MAP_LAYER_KEYS.ATMOSPHERIC_HAZE]: false,
        [MAP_LAYER_KEYS.SHOW_CALLSIGNS]: true,
      },
      baseLayer: "terrain",
    }),
    units: { ...DEFAULT_UNIT_PREFERENCES, distance: "km" },
    notifications: {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      nearbyAircraftEnabled: true,
    },
  };

  // The sheet mounts with defaults, then the providers hydrate from storage.
  const mountedDrafts = EMPTY_SETTINGS_SHEET_DRAFTS;
  assert.equal(resolveSettingsSheetDrafts(mountedDrafts, defaults).dirty, false);

  const afterHydration = resolveSettingsSheetDrafts(mountedDrafts, hydrated);
  assert.equal(
    afterHydration.dirty,
    false,
    "an untouched sheet opened after hydration should not report unsaved changes",
  );
  assert.equal(afterHydration.map.baseLayer, "terrain");
  assert.equal(mapSettingsToExplorerLayers(afterHydration.map).showAirspaces, true);
  assert.equal(
    mapSettingsToExplorerLayers(afterHydration.map).showAtmosphericHaze,
    false,
  );
  assert.equal(afterHydration.units.distance, "km");
  assert.equal(afterHydration.notifications.nearbyAircraftEnabled, true);

  const editedDrafts = editSettingsSheetDraft(
    mountedDrafts,
    hydrated,
    "map",
    (current) =>
      buildCustomMapSettings({
        settings: current,
        layerKey: MAP_LAYER_KEYS.NAVAID_MARKERS,
        value: true,
        now: "2026-12-05T00:00:00.000Z",
      }),
  );
  const edited = resolveSettingsSheetDrafts(editedDrafts, hydrated);
  assert.equal(edited.dirty, true);
  const editedLayers = mapSettingsToExplorerLayers(edited.map);
  assert.equal(editedLayers.showNavaidMarkers, true);
  assert.equal(
    editedLayers.showAirspaces,
    true,
    "one edit should keep every other stored map setting",
  );
  assert.equal(editedLayers.showAtmosphericHaze, false);
  assert.equal(edited.map.baseLayer, "terrain");
  assert.deepEqual(
    edited.units,
    hydrated.units,
    "saving a map edit should write back the stored units, not defaults",
  );
  assert.deepEqual(edited.notifications, hydrated.notifications);

  const unitDrafts = editSettingsSheetDraft(
    EMPTY_SETTINGS_SHEET_DRAFTS,
    hydrated,
    "units",
    (current) => ({ ...current, temperature: "f" }),
  );
  const unitEdit = resolveSettingsSheetDrafts(unitDrafts, hydrated);
  assert.equal(unitEdit.units.distance, "km");
  assert.equal(unitEdit.units.temperature, "f");
  assert.deepEqual(unitEdit.map, hydrated.map);
  assert.equal(unitEdit.dirty, true);

  console.log("mapSettingsSheetDrafts.test.ts ok");
});
