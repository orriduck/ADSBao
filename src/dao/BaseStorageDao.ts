/**
 * Base Data Access Object for safe browser Storage access (localStorage / sessionStorage).
 */
export abstract class BaseStorageDao<T> {
  protected readonly storageKey: string;
  protected readonly getStorage: () => Storage | null;

  constructor(
    storageKey: string,
    getStorage: () => Storage | null = () =>
      typeof window !== "undefined" ? window.localStorage : null,
  ) {
    this.storageKey = storageKey;
    this.getStorage = getStorage;
  }

  protected readRaw(): string | null {
    try {
      return this.getStorage()?.getItem(this.storageKey) ?? null;
    } catch {
      return null;
    }
  }

  protected writeRaw(value: string): boolean {
    try {
      const storage = this.getStorage();
      if (!storage) return false;
      storage.setItem(this.storageKey, value);
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    try {
      this.getStorage()?.removeItem(this.storageKey);
    } catch {
      /* ignore storage errors */
    }
  }

  abstract read(): T | null;
  abstract save(value: T): T;
}
