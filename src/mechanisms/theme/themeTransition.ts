// Smooth, Apple-restrained light/dark theme transition using the View Transitions
// API (radial clip-path reveal from the click origin), with rapid-toggle safety,
// zero-freeze transition gating for heavy WebGL/map subscribers, a graceful CSS
// fade fallback, and full prefers-reduced-motion compliance.
import {
  pauseGlassBend,
  resumeGlassBend,
} from "@/components/ui/glass-solid/glassBend";

const RADIAL_DURATION_MS = 420;
const RADIAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE_FALLBACK_MS = 280;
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
let pausedVideos: HTMLVideoElement[] = [];
let transitionSeq = 0;
const idleCallbacks = new Set<() => void>();

export function isThemeTransitionActive(): boolean {
  return activeTransition !== null || fallbackTimer !== null;
}

/**
 * Defers heavy work (e.g., MapLibre WebGL style swaps / 10-layer map React
 * re-renders) until an active theme transition settles so mobile GPUs keep a
 * locked 60fps radial sweep instead of freezing mid-transition.
 */
export function whenThemeTransitionIdle(callback: () => void): () => void {
  if (!isThemeTransitionActive()) {
    callback();
    return () => {};
  }
  idleCallbacks.add(callback);
  return () => {
    idleCallbacks.delete(callback);
  };
}

function flushIdleCallbacks() {
  if (idleCallbacks.size === 0) return;
  const queued = Array.from(idleCallbacks);
  idleCallbacks.clear();
  for (const cb of queued) {
    try {
      cb();
    } catch {
      // Isolate subscriber errors during post-transition flush
    }
  }
}

function pauseActiveVideosForTransition() {
  if (typeof document === "undefined" || typeof document.querySelectorAll !== "function") {
    return;
  }
  const videos = document.querySelectorAll("video");
  for (const video of videos) {
    if (!video.paused && !video.ended) {
      try {
        video.pause();
        pausedVideos.push(video);
      } catch {
        // Ignore unpausable media elements
      }
    }
  }
}

function resumePausedVideos() {
  if (pausedVideos.length === 0) return;
  const toResume = pausedVideos;
  pausedVideos = [];
  for (const video of toResume) {
    if (video.isConnected) {
      void video.play().catch(() => {});
    }
  }
}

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
    pauseGlassBend();
    pauseActiveVideosForTransition();
    root.dataset.themeTransition = "radial";
    let transition: ViewTransitionLike | null = null;
    try {
      // Synchronous callback: captures ::view-transition-new(root) immediately
      // without stalling the screen on async frames or heavy WebGL map rebuilds.
      transition = startViewTransition.call(document, () => {
        apply();
      });
    } catch {
      if (seq === transitionSeq && root.dataset.themeTransition === "radial") {
        delete root.dataset.themeTransition;
      }
      resumeGlassBend();
      resumePausedVideos();
      apply();
      flushIdleCallbacks();
      return;
    }

    if (!transition) {
      if (seq === transitionSeq && root.dataset.themeTransition === "radial") {
        delete root.dataset.themeTransition;
      }
      resumeGlassBend();
      resumePausedVideos();
      flushIdleCallbacks();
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
      resumeGlassBend();
      resumePausedVideos();
      flushIdleCallbacks();
    });
    return;
  }

  // Graceful fallback for browsers without View Transitions API
  if (fallbackTimer !== null) clearTimeout(fallbackTimer);
  pauseGlassBend();
  root.dataset.themeTransition = "fade";
  apply();
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (root.dataset.themeTransition === "fade") {
      delete root.dataset.themeTransition;
    }
    resumeGlassBend();
    flushIdleCallbacks();
  }, FADE_FALLBACK_MS);
}
