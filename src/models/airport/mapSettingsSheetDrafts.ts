import {
  normalizeMapSettings,
  serializeMapSettingsPersistenceSignature,
} from "@/models/airport/mapSettingsModel";

type DraftRecord = Record<string, any>;

export interface SettingsSheetValues {
  map: DraftRecord;
  units: DraftRecord;
  notifications: DraftRecord;
}

export type SettingsSheetDrafts = {
  [Key in keyof SettingsSheetValues]: SettingsSheetValues[Key] | null;
};

export const EMPTY_SETTINGS_SHEET_DRAFTS: SettingsSheetDrafts = Object.freeze({
  map: null,
  units: null,
  notifications: null,
});

export function resolveSettingsSheetDrafts(
  drafts: SettingsSheetDrafts,
  saved: SettingsSheetValues,
) {
  const map = normalizeMapSettings(drafts.map ?? saved.map);
  const units = drafts.units ?? saved.units;
  const notifications = drafts.notifications ?? saved.notifications;
  const dirty =
    serializeMapSettingsPersistenceSignature(map) !==
      serializeMapSettingsPersistenceSignature(saved.map) ||
    JSON.stringify(units) !== JSON.stringify(saved.units) ||
    JSON.stringify(notifications) !== JSON.stringify(saved.notifications);

  return { map, units, notifications, dirty };
}

export function editSettingsSheetDraft<Key extends keyof SettingsSheetValues>(
  drafts: SettingsSheetDrafts,
  saved: SettingsSheetValues,
  key: Key,
  update: (current: SettingsSheetValues[Key]) => SettingsSheetValues[Key],
): SettingsSheetDrafts {
  return { ...drafts, [key]: update(drafts[key] ?? saved[key]) };
}
