import { useCallback, useEffect, useRef, useState } from "react";

const WAKE_LOCK_STORAGE_KEY = "adsbao:wake-lock";

export interface WakeLockState {
  supported: boolean;
  active: boolean;
  error: string | null;
}

function readStoredWakeLockWanted(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) return true;
    const raw = window.localStorage.getItem(WAKE_LOCK_STORAGE_KEY);
    if (raw === "0" || raw === "false") return false;
    if (raw === "1" || raw === "true") return true;
  } catch {
    // Ignore storage access errors (private browsing / restricted iframes).
  }
  return true;
}

function writeStoredWakeLockWanted(wanted: boolean): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(WAKE_LOCK_STORAGE_KEY, wanted ? "1" : "0");
  } catch {
    // Ignore storage access errors.
  }
}

/**
 * Browser Screen Wake Lock hook.
 *
 * Calls navigator.wakeLock.request('screen') to prevent the device from
 * sleeping. Persists user preference across route changes/reloads, guards
 * against in-flight acquire/release races, and re-acquires on visibility
 * resume, focus, pageshow, or next user gesture if the OS silently drops the
 * lock (common on iOS Safari and battery-managed mobile browsers).
 */
export function useWakeLock(): [WakeLockState, () => void] {
  // Always start with supported=false so SSR and the first client render
  // match exactly. Actual support is detected in useEffect on the client.
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const acquiringRef = useRef(false);
  const unmountedRef = useRef(false);
  // Tracking is an eyes-on activity. Default wanted=true, persisted across
  // route transitions so toggling it off/on is never dropped.
  const wantedRef = useRef(true);

  useEffect(() => {
    unmountedRef.current = false;
    wantedRef.current = readStoredWakeLockWanted();
    try {
      if (typeof navigator !== "undefined" && "wakeLock" in navigator) {
        setSupported(true);
      }
    } catch {
      // navigator not available — leave supported as false.
    }
    return () => {
      unmountedRef.current = true;
    };
  }, []);

  const releaseLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (!sentinel) return;
    try {
      await sentinel.release();
    } catch {
      // Ignore release errors.
    }
  }, []);

  const acquireLock = useCallback(async () => {
    if (
      !supported ||
      !wantedRef.current ||
      unmountedRef.current ||
      sentinelRef.current ||
      acquiringRef.current
    ) {
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    acquiringRef.current = true;
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      // Guard against toggle-off or unmount while request() was in flight.
      if (!wantedRef.current || unmountedRef.current) {
        sentinel.release().catch(() => {});
        return;
      }
      sentinelRef.current = sentinel;
      setActive(true);
      setError(null);

      sentinel.addEventListener("release", () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        if (!unmountedRef.current) {
          setActive(false);
        }
      });
    } catch (err: any) {
      if (!unmountedRef.current) {
        setError(err?.message ?? "Failed to acquire wake lock");
        setActive(false);
      }
      sentinelRef.current = null;
    } finally {
      acquiringRef.current = false;
    }
  }, [supported]);

  const toggle = useCallback(() => {
    const nextWanted = !wantedRef.current;
    wantedRef.current = nextWanted;
    writeStoredWakeLockWanted(nextWanted);
    if (nextWanted) {
      void acquireLock();
    } else {
      setActive(false);
      void releaseLock();
    }
  }, [acquireLock, releaseLock]);

  // Acquire as soon as browser support is known.
  useEffect(() => {
    if (supported && wantedRef.current && !sentinelRef.current) {
      void acquireLock();
    }
  }, [supported, acquireLock]);

  // Re-acquire when returning to foreground or on next user interaction if the
  // OS silently released the sentinel (e.g. lock screen, control center, low
  // power prompt, or initial pre-gesture rejection on iOS Safari).
  useEffect(() => {
    if (!supported) return undefined;

    const tryReacquire = () => {
      if (
        document.visibilityState === "visible" &&
        wantedRef.current &&
        !sentinelRef.current
      ) {
        void acquireLock();
      }
    };

    document.addEventListener("visibilitychange", tryReacquire);
    window.addEventListener("pageshow", tryReacquire);
    window.addEventListener("focus", tryReacquire);
    window.addEventListener("pointerdown", tryReacquire, { passive: true });
    window.addEventListener("keydown", tryReacquire, { passive: true });

    return () => {
      document.removeEventListener("visibilitychange", tryReacquire);
      window.removeEventListener("pageshow", tryReacquire);
      window.removeEventListener("focus", tryReacquire);
      window.removeEventListener("pointerdown", tryReacquire);
      window.removeEventListener("keydown", tryReacquire);
    };
  }, [supported, acquireLock]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      if (sentinelRef.current) {
        sentinelRef.current.release().catch(() => {});
        sentinelRef.current = null;
      }
    };
  }, []);

  return [{ supported, active, error }, toggle];
}
