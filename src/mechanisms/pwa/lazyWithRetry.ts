import { lazy, type ComponentType, type LazyExoticComponent } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "adsbao:chunk-reload";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
const TRANSIENT_RETRY_DELAY_MS = 300;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : String(error ?? "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk \d+ failed|Unable to preload CSS/i.test(
    message,
  );
}

/**
 * Triggers at most one automatic page reload within `CHUNK_RELOAD_COOLDOWN_MS`
 * for the current path so a stale-deploy chunk 404 transparently upgrades to
 * the latest bundle without ever causing a reload loop.
 */
export function attemptChunkErrorReload(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const path = `${window.location.pathname}${window.location.search}`;
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { path?: string; at?: number };
      if (
        parsed?.path === path &&
        typeof parsed?.at === "number" &&
        Date.now() - parsed.at < CHUNK_RELOAD_COOLDOWN_MS
      ) {
        return false;
      }
    }
    window.sessionStorage.setItem(
      CHUNK_RELOAD_STORAGE_KEY,
      JSON.stringify({ path, at: Date.now() }),
    );
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function installVitePreloadErrorRecovery(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    attemptChunkErrorReload();
  });
}

export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }
      // Retry once after a short delay for transient mobile network drops
      await new Promise((resolve) =>
        window.setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS),
      );
      try {
        return await importer();
      } catch (secondError) {
        if (isChunkLoadError(secondError) && attemptChunkErrorReload()) {
          // Keep Suspense pending while the browser reloads to the new build
          return await new Promise<never>(() => undefined);
        }
        throw secondError;
      }
    }
  });
}
