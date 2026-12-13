// Smooth, Apple-restrained light/dark theme transition using the View Transitions
// API (radial clip-path reveal from the click origin), with a graceful CSS fade
// fallback for browsers without startViewTransition and full prefers-reduced-motion
// compliance.

const RADIAL_DURATION_MS = 460;
const RADIAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE_FALLBACK_MS = 300;
const POINTER_ORIGIN_FRESH_MS = 1_500;

type PointerOrigin = { x: number; y: number; at: number };

let lastPointerOrigin: PointerOrigin | null = null;
let pointerTrackingInstalled = false;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

function installPointerOriginTracker() {
  if (pointerTrackingInstalled || typeof window === "undefined") return;
  pointerTrackingInstalled = true;
  const record = (event: PointerEvent) => {
    if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
    lastPointerOrigin = {
      x: event.clientX,
      y: event.clientY,
      at: performance.now(),
    };
  };
  window.addEventListener("pointerdown", record, { passive: true, capture: true });
}

export function resolveThemeTransitionOrigin(
  viewportWidth: number,
  viewportHeight: number,
  pointer: PointerOrigin | null = lastPointerOrigin,
  nowMs = typeof performance !== "undefined" ? performance.now() : Date.now(),
): { x: number; y: number; maxRadius: number } {
  const vw = Math.max(1, viewportWidth || 1);
  const vh = Math.max(1, viewportHeight || 1);
  const freshPointer =
    pointer && nowMs - pointer.at <= POINTER_ORIGIN_FRESH_MS ? pointer : null;
  // Default to bottom-center/right toolbar area when triggered via keyboard
  const x = freshPointer ? Math.max(0, Math.min(vw, freshPointer.x)) : vw * 0.5;
  const y = freshPointer ? Math.max(0, Math.min(vh, freshPointer.y)) : vh - 48;
  const maxRadius = Math.hypot(Math.max(x, vw - x), Math.max(y, vh - y));
  return { x, y, maxRadius };
}

export function prefersReducedThemeMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ensureThemePointerTracking(): void {
  installPointerOriginTracker();
}

/**
 * Runs a DOM theme mutation (`apply`) with a radial View Transition when the
 * resolved light/dark scheme actually changes. Falls back cleanly to a short
 * color crossfade when View Transitions are unsupported, and runs synchronously
 * when reduced motion is preferred or the resolved scheme is unchanged.
 */
export function runThemeTransition({
  willChangeResolvedTheme,
  apply,
}: {
  willChangeResolvedTheme: boolean;
  apply: () => void;
}): void {
  if (
    !willChangeResolvedTheme ||
    typeof document === "undefined" ||
    typeof window === "undefined" ||
    prefersReducedThemeMotion()
  ) {
    apply();
    return;
  }

  const root = document.documentElement;
  const startViewTransition = (
    document as Document & {
      startViewTransition?: (cb: () => void) => {
        ready: Promise<void>;
        finished: Promise<void>;
      };
    }
  ).startViewTransition;

  if (typeof startViewTransition === "function") {
    const { x, y, maxRadius } = resolveThemeTransitionOrigin(
      window.innerWidth,
      window.innerHeight,
    );
    root.dataset.themeTransition = "radial";
    let transition: { ready: Promise<void>; finished: Promise<void> } | null = null;
    try {
      transition = startViewTransition.call(document, () => {
        apply();
      });
    } catch {
      delete root.dataset.themeTransition;
      apply();
      return;
    }

    if (!transition) {
      delete root.dataset.themeTransition;
      return;
    }

    transition.ready
      .then(() => {
        if (typeof root.animate !== "function") return;
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${Math.ceil(maxRadius)}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: RADIAL_DURATION_MS,
            easing: RADIAL_EASING,
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {
        // Ignore aborted or skipped view transitions
      });

    transition.finished.finally(() => {
      if (root.dataset.themeTransition === "radial") {
        delete root.dataset.themeTransition;
      }
    });
    return;
  }

  // Graceful fallback for browsers without View Transitions API
  if (fallbackTimer !== null) clearTimeout(fallbackTimer);
  root.dataset.themeTransition = "fade";
  apply();
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (root.dataset.themeTransition === "fade") {
      delete root.dataset.themeTransition;
    }
  }, FADE_FALLBACK_MS);
}
