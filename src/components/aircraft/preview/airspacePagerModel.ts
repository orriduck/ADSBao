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
