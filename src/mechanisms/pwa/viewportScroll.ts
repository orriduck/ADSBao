type ScrollTarget = HTMLElement | null | undefined | (() => HTMLElement | null | undefined);

const VIEWPORT_SCROLL_RESET_DELAYS_MS = [120, 360] as const;

function resolveScrollTarget(target: ScrollTarget) {
  return typeof target === "function" ? target() : target;
}

export function resetViewportScroll(target?: ScrollTarget) {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  resolveScrollTarget(target)?.scrollTo({ top: 0, left: 0 });
}

export function scheduleViewportScrollReset(target?: ScrollTarget) {
  if (typeof window === "undefined") return () => {};

  resetViewportScroll(target);

  let cancelled = false;
  let frameId: number | null = null;
  let timeoutIds: number[] = [];

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    if (frameId != null) {
      window.cancelAnimationFrame(frameId);
      frameId = null;
    }
    timeoutIds.forEach((timeoutId) => window.clearTimeout(timeoutId));
    timeoutIds = [];
    window.removeEventListener("touchstart", cancel);
    window.removeEventListener("wheel", cancel);
    window.removeEventListener("pointerdown", cancel);
  };

  // Stop any queued post-commit scroll resets the moment the user begins
  // scrolling or interacting so early gestures are never yanked back to top.
  window.addEventListener("touchstart", cancel, { passive: true, once: true });
  window.addEventListener("wheel", cancel, { passive: true, once: true });
  window.addEventListener("pointerdown", cancel, { passive: true, once: true });

  // iOS standalone may settle root scroll after rotation and route commits.
  frameId = window.requestAnimationFrame(() => {
    frameId = null;
    if (!cancelled) resetViewportScroll(target);
  });
  timeoutIds = VIEWPORT_SCROLL_RESET_DELAYS_MS.map((delayMs) =>
    window.setTimeout(() => {
      if (!cancelled) resetViewportScroll(target);
    }, delayMs),
  );

  return cancel;
}
