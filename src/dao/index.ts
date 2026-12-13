import {
  readStoredMapSettings,
  writeStoredMapSettings,
} from "./mapSettingsStorage";
import {
  readStoredUnitPreferences,
  writeStoredUnitPreferences,
} from "./unitPreferencesStorage";
import {
  readStoredNotificationPreferences,
  writeStoredNotificationPreferences,
} from "./notificationPreferencesStorage";
import {
  mergeTrackedFlightMetadata,
  readTrackedFlightMetadata,
  writeTrackedFlightMetadata,
} from "./trackedFlightMetadataStorage";
import {
  getMotionPermissionStatus,
  requestMotionPermission,
} from "./motionPermissionStore";
import {
  WakeLockPreferenceDao,
  wakeLockPreferenceDao,
} from "./wakeLockPreferenceStorage";
import { BaseStorageDao } from "./BaseStorageDao";
import type { UnitPreferences } from "@/models/app/unitPreferencesModel";
import type { NotificationPreferences } from "@/models/notifications/notificationPreferencesModel";

export class MapSettingsDao {
  read(device?: unknown) {
    return readStoredMapSettings(device);
  }

  save(
    ...args: Parameters<typeof writeStoredMapSettings>
  ): ReturnType<typeof writeStoredMapSettings> {
    return writeStoredMapSettings(...args);
  }
}

export class UnitPreferencesDao extends BaseStorageDao<UnitPreferences> {
  constructor() {
    super("adsbao.unitPreferences");
  }

  read(): UnitPreferences | null {
    return readStoredUnitPreferences();
  }

  save(preferences: UnitPreferences): UnitPreferences {
    writeStoredUnitPreferences(preferences);
    return preferences;
  }
}

export class NotificationPrefsDao extends BaseStorageDao<NotificationPreferences> {
  constructor() {
    super("adsbao.notificationPreferences");
  }

  read(): NotificationPreferences | null {
    return readStoredNotificationPreferences();
  }

  save(preferences: NotificationPreferences): NotificationPreferences {
    writeStoredNotificationPreferences(preferences);
    return preferences;
  }
}

export class TrackedFlightDao {
  read(
    ...args: Parameters<typeof readTrackedFlightMetadata>
  ): ReturnType<typeof readTrackedFlightMetadata> {
    return readTrackedFlightMetadata(...args);
  }

  save(
    ...args: Parameters<typeof writeTrackedFlightMetadata>
  ): ReturnType<typeof writeTrackedFlightMetadata> {
    return writeTrackedFlightMetadata(...args);
  }

  merge<T extends Parameters<typeof mergeTrackedFlightMetadata>[0] extends { aircraft?: infer A } ? A : never>(
    input?: Parameters<typeof mergeTrackedFlightMetadata<T>>[0],
  ) {
    return mergeTrackedFlightMetadata(input);
  }
}

export class MotionPermissionDao {
  getStatus() {
    return getMotionPermissionStatus();
  }

  request() {
    return requestMotionPermission();
  }
}

export const mapSettingsDao = new MapSettingsDao();
export const unitPreferencesDao = new UnitPreferencesDao();
export const notificationPrefsDao = new NotificationPrefsDao();
export const trackedFlightDao = new TrackedFlightDao();
export const motionPermissionDao = new MotionPermissionDao();

export { BaseStorageDao, WakeLockPreferenceDao, wakeLockPreferenceDao };
