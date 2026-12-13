// Smooth, Apple-restrained light/dark theme transition using the View Transitions
// API (radial clip-path reveal from the click origin), with rapid-toggle safety,
// atomic React/MutationObserver paint alignment, a graceful CSS fade fallback,
// and full prefers-reduced-motion compliance.

const RADIAL_DURATION_MS = 480;
const RADIAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE_FALLBACK_MS = 300;
const POINTER_ORIGIN_FRESH_MS = 1_500;

type PointerOrigin = { x: number; y: number; at: number };
type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
};

let lastPointerOrigin: PointerOrigin | null = null;
let pointerTrackingInstalled = false;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
let activeTransition: ViewTransitionLike | null = null;
let activeAnimation: Animation | null = null;
let transitionSeq = 0;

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
  // Default to bottom-center toolbar area when triggered via keyboard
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

function waitForNextFrame(): Promise<void> {
  if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function cancelInFlightTransition() {
  if (activeAnimation) {
    try {
      activeAnimation.cancel();
    } catch {
      // Ignore already-finished animation cancellation
    }
    activeAnimation = null;
  }
  if (activeTransition) {
    try {
      activeTransition.skipTransition?.();
    } catch {
      // Ignore already-settled view transition
    }
    activeTransition = null;
  }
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
      startViewTransition?: (cb: () => void | Promise<void>) => ViewTransitionLike;
    }
  ).startViewTransition;

  if (typeof startViewTransition === "function") {
    cancelInFlightTransition();
    const seq = ++transitionSeq;
    const { x, y, maxRadius } = resolveThemeTransitionOrigin(
      window.innerWidth,
      window.innerHeight,
    );
    root.dataset.themeTransition = "radial";
    let transition: ViewTransitionLike | null = null;
    try {
      transition = startViewTransition.call(document, async () => {
        apply();
        // Yield one animation frame so React state (closed dropdown, swapped
        // sun/moon icon) and MutationObserver-driven map overlays (aircraft,
        // runway markings) commit before ::view-transition-new(root) snapshots.
        await waitForNextFrame();
      });
    } catch {
      if (seq === transitionSeq && root.dataset.themeTransition === "radial") {
        delete root.dataset.themeTransition;
      }
      apply();
      return;
    }

    if (!transition) {
      if (seq === transitionSeq && root.dataset.themeTransition === "radial") {
        delete root.dataset.themeTransition;
      }
      return;
    }

    activeTransition = transition;

    transition.ready
      .then(() => {
        if (seq !== transitionSeq || typeof root.animate !== "function") return;
        activeAnimation = root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${Math.ceil(maxRadius)}px at ${x}px ${y}px)`,
            ],
            opacity: [0.92, 1],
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
      if (seq !== transitionSeq) return;
      activeTransition = null;
      activeAnimation = null;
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
