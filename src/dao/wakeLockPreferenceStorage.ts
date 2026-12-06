import { BaseStorageDao } from "./BaseStorageDao";

const STORAGE_KEY = "adsbao:wake-lock:v1";

/**
 * Persists the user's Screen Wake Lock preference (default: enabled).
 */
export class WakeLockPreferenceDao extends BaseStorageDao<boolean> {
  constructor() {
    super(STORAGE_KEY);
  }

  read(): boolean | null {
    const raw = this.readRaw();
    if (raw === "0" || raw === "false") return false;
    if (raw === "1" || raw === "true") return true;
    return null;
  }

  save(wanted: boolean): boolean {
    this.writeRaw(wanted ? "1" : "0");
    return wanted;
  }
}

export const wakeLockPreferenceDao = new WakeLockPreferenceDao();
