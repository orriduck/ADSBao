// Glisse's segmented-control slide spring (glisse/src/internal/segments.tsx,
// REST). Glisse does not export it, so the constants are mirrored here.
const STIFFNESS = 1024;
const DAMPING = 58.9;
const HALF = DAMPING / 2;
const OMEGA = Math.sqrt(STIFFNESS - HALF * HALF);
const SETTLED = 0.05;

type Axis = { value: number; velocity: number; target: number };

function advance(axis: Axis, dt: number) {
  const x = axis.value - axis.target;
  const v = axis.velocity;
  const decay = Math.exp(-HALF * dt);
  const cos = Math.cos(OMEGA * dt);
  const sin = Math.sin(OMEGA * dt);
  axis.value = axis.target + decay * (x * cos + ((v + HALF * x) / OMEGA) * sin);
  axis.velocity =
    decay * (v * cos - ((HALF * v + STIFFNESS * x) / OMEGA) * sin);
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
 * Springs a pill between items with transforms only. The pill's layout width
 * changes once per move; during the slide it is scaled from that width, as
 * Glisse scales its own lens.
 */
export function createPillMotion(pill: HTMLElement) {
  const x: Axis = { value: 0, velocity: 0, target: 0 };
  const width: Axis = { value: 0, velocity: 0, target: 0 };
  let placed = false;
  let frame = 0;
  let last = 0;

  const paint = () => {
    const scale = width.target > 0 ? width.value / width.target : 1;
    pill.style.transform =
      Math.abs(scale - 1) < 0.001
        ? `translate3d(${x.value}px, 0, 0)`
        : `translate3d(${x.value}px, 0, 0) scaleX(${scale})`;
    const sheen = Math.max(-1, Math.min(1, x.velocity / 1600));
    pill.style.setProperty("--glow-pill-sheen", sheen.toFixed(3));
  };

  const stop = () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const tick = (now: number) => {
    const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    advance(x, dt);
    advance(width, dt);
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
      if (size !== width.target) pill.style.width = `${size}px`;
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
