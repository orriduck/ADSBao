export type Spring = { stiffness: number; damping: number };

// Glisse's segmented-control slide spring (glisse/src/internal/segments.tsx,
// REST). Glisse does not export it, so the constants are mirrored here.
export const GLISSE_SLIDE: Spring = { stiffness: 1024, damping: 58.9 };

const SETTLED = 0.05;

type Axis = { value: number; velocity: number; target: number };

function advance(axis: Axis, dt: number, { stiffness, damping }: Spring) {
  const half = damping / 2;
  const omega = Math.sqrt(stiffness - half * half);
  const x = axis.value - axis.target;
  const v = axis.velocity;
  const decay = Math.exp(-half * dt);
  const cos = Math.cos(omega * dt);
  const sin = Math.sin(omega * dt);
  axis.value = axis.target + decay * (x * cos + ((v + half * x) / omega) * sin);
  axis.velocity =
    decay * (v * cos - ((half * v + stiffness * x) / omega) * sin);
}

const settled = (axis: Axis) =>
  Math.abs(axis.value - axis.target) < SETTLED &&
  Math.abs(axis.velocity) < SETTLED * 10;

function prefersReducedPillMotion() {
  return (
    typeof window === "undefined" ||
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export type PillMotion = ReturnType<typeof createPillMotion>;

/**
 * Springs an element between items with transforms only. Its layout width
 * changes once per move; during the slide it is scaled from that width, as
 * Glisse scales its own lens. The spring must be underdamped.
 */
export function createPillMotion(element: HTMLElement, spring: Spring) {
  const x: Axis = { value: 0, velocity: 0, target: 0 };
  const width: Axis = { value: 0, velocity: 0, target: 0 };
  let placed = false;
  let frame = 0;
  let last = 0;

  const paint = () => {
    const scale = width.target > 0 ? width.value / width.target : 1;
    element.style.transform =
      Math.abs(scale - 1) < 0.001
        ? `translate3d(${x.value}px, 0, 0)`
        : `translate3d(${x.value}px, 0, 0) scaleX(${scale})`;
  };

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    advance(x, dt, spring);
    advance(width, dt, spring);
    if (settled(x) && settled(width)) {
      x.value = x.target;
      width.value = width.target;
      x.velocity = width.velocity = 0;
      frame = 0;
      paint();
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  };

  return {
    moveTo(left: number, size: number, instant = false) {
      if (placed && left === x.target && size === width.target) return;
      x.target = left;
      if (size !== width.target) element.style.width = `${size}px`;
      width.target = size;
      if (!placed || instant || prefersReducedPillMotion()) {
        stop();
        placed = true;
        x.value = left;
        width.value = size;
        x.velocity = width.velocity = 0;
        paint();
        return;
      }
      paint();
      if (frame) return;
      last = Number(document.timeline?.currentTime ?? performance.now());
      frame = requestAnimationFrame(tick);
    },
    stop,
  };
}
