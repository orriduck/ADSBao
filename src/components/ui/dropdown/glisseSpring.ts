// Glisse's own combobox card motion (glisse/src/combobox.tsx): a critically
// damped spring that grows the glass out of its trigger and blurs the list in.
// Glisse does not export it, so the constants are mirrored here.
const STIFFNESS = 1296;
const DAMPING = 72;
const START = 0.5;
const FADE = 0.5;
const THROW = 8;
const GIVE = 0.2;
const REST = 0.001;
const STEP = 0.004;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function prefersReducedDropdownMotion() {
  return (
    typeof window === "undefined" ||
    document.hidden ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function paintDropdownFrame(
  surface: HTMLElement,
  list: HTMLElement,
  value: number,
  fade = 1,
) {
  const t = clamp(value);
  const settled = value === 1 && fade === 1;
  const scale = settled ? "" : `scale(${START + 0.5 * t})`;
  surface.style.transform = scale;
  list.style.transform = scale;
  surface.style.opacity = String(clamp(t / FADE) * fade);
  list.style.opacity = String(clamp((t - 0.2) / 0.6) * fade * fade);
  list.style.filter = t === 1 ? "" : `blur(${4 * (1 - t)}px)`;
}

/** Drives one dropdown card open and closed on Glisse's menu spring. */
export function createDropdownSpring(
  surface: HTMLElement,
  list: HTMLElement,
  onClosed: () => void,
) {
  let value = 0;
  let velocity = 0;
  let target = 0;
  let closingFrom: number | null = null;
  let frame = 0;
  let last = 0;

  const paint = () => {
    const fade =
      closingFrom === null ? 1 : clamp((value - closingFrom) / GIVE);
    paintDropdownFrame(surface, list, value, fade);
    if (closingFrom !== null && fade < 0.03) {
      stop();
      onClosed();
      return false;
    }
    return true;
  };

  const tick = (now: number) => {
    let remaining = Math.min(0.064, Math.max(0, (now - last) / 1000));
    last = now;
    while (remaining > 0) {
      const dt = Math.min(STEP, remaining);
      remaining -= dt;
      velocity += (-STIFFNESS * (value - target) - DAMPING * velocity) * dt;
      value += velocity * dt;
    }
    if (Math.abs(value - target) < REST && Math.abs(velocity) < REST * 10) {
      value = target;
      velocity = 0;
      frame = 0;
      paint();
      return;
    }
    if (paint()) frame = requestAnimationFrame(tick);
  };

  const run = () => {
    if (frame) return;
    last = Number(document.timeline?.currentTime ?? performance.now());
    frame = requestAnimationFrame(tick);
  };

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  return {
    open() {
      closingFrom = null;
      target = 1;
      if (prefersReducedDropdownMotion()) {
        stop();
        value = 1;
        velocity = 0;
        paint();
        return;
      }
      if (value < 0.05) velocity = THROW;
      paint();
      run();
    },
    close() {
      if (prefersReducedDropdownMotion()) {
        stop();
        onClosed();
        return;
      }
      closingFrom = value - GIVE;
      target = closingFrom;
      run();
    },
    stop,
  };
}
