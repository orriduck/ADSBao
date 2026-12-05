type Spring = { stiffness: number; damping: number };

// Glisse's segmented-control slide spring (glisse/src/internal/segments.tsx,
// REST). Glisse does not export it, so the constants are mirrored here.
export const GLISSE_SLIDE: Spring = { stiffness: 1024, damping: 58.9 };

export type Box = { x: number; y: number; width: number; height: number };

const SETTLED = 0.05;
const KEYS = ["x", "y", "width", "height"] as const;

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

function prefersReducedMotion() {
  return (
    typeof window === "undefined" ||
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** One springing number, e.g. a pager track's x. Velocity is in units per second. */
export function createSpringValue(spring: Spring, paint: (value: number) => void) {
  const axis: Axis = { value: 0, velocity: 0, target: 0 };
  let frame = 0;
  let last = 0;

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    advance(axis, dt, spring);
    if (settled(axis)) {
      axis.value = axis.target;
      axis.velocity = 0;
      frame = 0;
    } else {
      frame = requestAnimationFrame(tick);
    }
    paint(axis.value);
  };

  return {
    value: () => axis.value,
    set(value: number) {
      stop();
      axis.value = value;
      axis.target = value;
      axis.velocity = 0;
      paint(value);
    },
    springTo(target: number, velocity = axis.velocity) {
      axis.target = target;
      axis.velocity = velocity;
      if (prefersReducedMotion()) {
        this.set(target);
        return;
      }
      if (frame) return;
      last = Number(document.timeline?.currentTime ?? performance.now());
      frame = requestAnimationFrame(tick);
    },
    stop,
  };
}

/**
 * Springs an element between boxes with transforms only. Its layout size
 * changes once per move; during the slide it is scaled from that size, as
 * Glisse scales its own lens. The spring must be underdamped.
 */
export function createLensMotion(element: HTMLElement, spring: Spring) {
  const axes = Object.fromEntries(
    KEYS.map((key) => [key, { value: 0, velocity: 0, target: 0 }]),
  ) as Record<(typeof KEYS)[number], Axis>;
  let placed = false;
  let frame = 0;
  let last = 0;

  const paint = () => {
    const { x, y, width, height } = axes;
    const sx = width.target > 0 ? width.value / width.target : 1;
    const sy = height.target > 0 ? height.value / height.target : 1;
    const move = `translate3d(${x.value}px, ${y.value}px, 0)`;
    element.style.transform =
      Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001
        ? move
        : `${move} scale(${sx}, ${sy})`;
  };

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    for (const key of KEYS) advance(axes[key], dt, spring);
    if (KEYS.every((key) => settled(axes[key]))) {
      for (const key of KEYS) {
        axes[key].value = axes[key].target;
        axes[key].velocity = 0;
      }
      frame = 0;
      paint();
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  };

  return {
    moveTo(box: Box, instant = false) {
      if (placed && KEYS.every((key) => axes[key].target === box[key])) return;
      if (box.width !== axes.width.target) element.style.width = `${box.width}px`;
      if (box.height !== axes.height.target) {
        element.style.height = `${box.height}px`;
      }
      for (const key of KEYS) axes[key].target = box[key];
      if (!placed || instant || prefersReducedMotion()) {
        stop();
        placed = true;
        for (const key of KEYS) {
          axes[key].value = box[key];
          axes[key].velocity = 0;
        }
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
