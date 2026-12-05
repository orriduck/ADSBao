type AirspaceOption = Record<string, any>;

export type PagerBox = { x: number; y: number; width: number; height: number };

export function uniqueAirspaces(airspaces: AirspaceOption[] | null | undefined) {
  const seen = new Set<string>();
  return (airspaces || []).filter((airspace) => {
    const id = String(airspace?.id || "").trim();
    const key = id || String(airspace?.name || "").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function resolveActiveAirspaceIndex(
  airspaces: AirspaceOption[],
  selectedAirspaceId = "",
) {
  if (!selectedAirspaceId) return 0;
  const activeIndex = airspaces.findIndex(
    (airspace) => String(airspace?.id || "").trim() === selectedAirspaceId,
  );
  return activeIndex >= 0 ? activeIndex : 0;
}

/** Index a pager key moves to, or null when the key is not a pager key. */
export function resolvePagerKeyIndex(key: string, activeIndex: number, count: number) {
  if (count < 2) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return Math.min(count - 1, activeIndex + 1);
    case "ArrowLeft":
    case "ArrowUp":
      return Math.max(0, activeIndex - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The active pill, centred on its dot's slot. */
export function resolvePagerPillBox(slot: PagerBox, pillWidth: number, pillHeight: number): PagerBox {
  return {
    x: slot.x + (slot.width - pillWidth) / 2,
    y: slot.y + (slot.height - pillHeight) / 2,
    width: pillWidth,
    height: pillHeight,
  };
}

// Swipe between the overlapping airspaces on the focus card.
const SWIPE_SLOP_PX = 8;
const SWIPE_EDGE_RESISTANCE = 0.3;
const SWIPE_FLICK_PX_PER_MS = 0.3;
const SWIPE_VELOCITY_WINDOW_MS = 100;

export type SwipeSample = { t: number; x: number };

/** The axis a drag commits to once it leaves the slop, or null while undecided. */
export function resolveSwipeAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_SLOP_PX) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/** Track offset under the finger, with resistance past the first and last page. */
export function resolveSwipeTrackX(rawX: number, count: number, width: number) {
  const min = -Math.max(0, count - 1) * width;
  if (rawX > 0) return rawX * SWIPE_EDGE_RESISTANCE;
  if (rawX < min) return min + (rawX - min) * SWIPE_EDGE_RESISTANCE;
  return rawX;
}

/** Finger speed in px/ms over the last samples; positive is rightward. */
export function resolveSwipeVelocity(samples: SwipeSample[]) {
  const last = samples[samples.length - 1];
  if (!last) return 0;
  const first =
    samples.find((sample) => last.t - sample.t <= SWIPE_VELOCITY_WINDOW_MS) ?? last;
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

/** Page a released swipe settles on: one page per flick, else the nearest page. */
export function resolveSwipeIndex({
  fromIndex,
  count,
  dx,
  velocity,
  width,
}: {
  fromIndex: number;
  count: number;
  dx: number;
  velocity: number;
  width: number;
}) {
  if (count < 2 || width <= 0) return Math.max(0, Math.min(count - 1, fromIndex));
  const flick =
    Math.abs(velocity) >= SWIPE_FLICK_PX_PER_MS && Math.sign(velocity) === Math.sign(dx);
  const step = flick ? -Math.sign(dx) : -Math.round(dx / width);
  return Math.max(0, Math.min(count - 1, fromIndex + step));
}

/** Swipe deck pages and selection, in the same order as the page dots. */
export function resolveAirspaceSwipeDeck(
  airspace: AirspaceOption | null | undefined,
  airspaces: AirspaceOption[] | null | undefined,
  selectedAirspaceId: string,
  onSelectAirspace: ((airspaceId: string) => void) | null,
) {
  const options = uniqueAirspaces(airspaces);
  const pages = options.length ? options : airspace ? [airspace] : [];
  return {
    airspaces: pages,
    activeIndex: resolveActiveAirspaceIndex(pages, selectedAirspaceId),
    onSelectIndex: (index: number) => {
      const id = String(pages[index]?.id || "").trim();
      if (id) onSelectAirspace?.(id);
    },
  };
}
