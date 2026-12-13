import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  THEME_SYSTEM,
  applyThemePreference,
  initThemePreference,
  nextTheme,
  sanitizeTheme,
  writeStoredTheme,
} from "@/utils/theme";
import { getThemeIconKey, getThemeTitle } from "@/models/app/themePreference";
import {
  ensureThemePointerTracking,
  runThemeTransition,
} from "@/mechanisms/theme/themeTransition";

function resolveTargetTheme(
  preference: string,
  mql: MediaQueryList | null,
): "light" | "dark" {
  if (preference === "light") return "light";
  if (preference === "dark") return "dark";
  return mql?.matches ? "dark" : "light";
}

export function useThemePreference() {
  const [themePreference, setThemePreference] = useState<string>(THEME_SYSTEM);
  const mediaQueryList = useRef<MediaQueryList | null>(null);
  const themePreferenceRef = useRef<string>(THEME_SYSTEM);

  useEffect(() => {
    themePreferenceRef.current = themePreference;
  }, [themePreference]);

  useEffect(() => {
    ensureThemePointerTracking();
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    mediaQueryList.current = mql;
    const initialized = initThemePreference({
      mediaQueryList: mql,
    });
    setThemePreference(initialized.preference);
    themePreferenceRef.current = initialized.preference;
    // Mirror localStorage into the cookie so the server-rendered
    // <html data-theme> matches the user's stored choice on the next
    // request. One-shot migration for users who pre-date the cookie.
    writeStoredTheme(initialized.preference);

    const listener = () => {
      if (themePreferenceRef.current === THEME_SYSTEM) {
        applyThemePreference({
          theme: THEME_SYSTEM,
          mediaQueryList: mediaQueryList.current ?? undefined,
        });
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== "theme") return;
      const next = sanitizeTheme(event.newValue);
      setThemePreference(next);
      themePreferenceRef.current = next;
      applyThemePreference({
        theme: next,
        mediaQueryList: mediaQueryList.current ?? undefined,
      });
    };

    mql.addEventListener("change", listener);
    window.addEventListener("storage", handleStorage);
    return () => {
      mql.removeEventListener("change", listener);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const applySelectedTheme = useCallback((theme) => {
    const next = sanitizeTheme(theme);
    const mql =
      mediaQueryList.current ??
      (typeof window !== "undefined"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null);
    const currentResolved =
      typeof document !== "undefined"
        ? document.documentElement.getAttribute("data-theme")
        : null;
    const nextResolved = resolveTargetTheme(next, mql);
    const willChangeResolvedTheme =
      currentResolved !== null && currentResolved !== nextResolved;

    setThemePreference(next);
    themePreferenceRef.current = next;
    writeStoredTheme(next);

    runThemeTransition({
      willChangeResolvedTheme,
      apply: () => {
        applyThemePreference({
          theme: next,
          mediaQueryList: mql ?? undefined,
        });
      },
    });
  }, []);

  const selectTheme = useCallback((theme) => {
    const next = sanitizeTheme(theme);
    applySelectedTheme(next);
    return true;
  }, [applySelectedTheme]);

  const cycleTheme = useCallback(() => {
    selectTheme(nextTheme(themePreferenceRef.current));
  }, [selectTheme]);

  return useMemo(
    () => ({
      themePreference,
      themeTitle: getThemeTitle(themePreference),
      themeIconKey: getThemeIconKey(themePreference),
      cycleTheme,
      selectTheme,
    }),
    [cycleTheme, selectTheme, themePreference],
  );
}
