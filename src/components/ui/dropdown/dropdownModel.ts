export type DropdownNavigationKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

const NAVIGATION_KEYS = new Set<string>(["ArrowDown", "ArrowUp", "Home", "End"]);

export function isNavigationKey(key: string): key is DropdownNavigationKey {
  return NAVIGATION_KEYS.has(key);
}

function firstEnabled(enabled: readonly boolean[], from: number, step: 1 | -1) {
  const count = enabled.length;
  for (let offset = 0; offset < count; offset += 1) {
    const index = (((from + offset * step) % count) + count) % count;
    if (enabled[index]) return index;
  }
  return -1;
}

export function moveActiveIndex(
  enabled: readonly boolean[],
  current: number,
  key: DropdownNavigationKey,
) {
  if (!enabled.some(Boolean)) return -1;
  if (key === "Home") return firstEnabled(enabled, 0, 1);
  if (key === "End") return firstEnabled(enabled, enabled.length - 1, -1);
  if (current < 0) {
    return key === "ArrowDown"
      ? firstEnabled(enabled, 0, 1)
      : firstEnabled(enabled, enabled.length - 1, -1);
  }
  return key === "ArrowDown"
    ? firstEnabled(enabled, current + 1, 1)
    : firstEnabled(enabled, current - 1, -1);
}

export function initialActiveIndex(
  enabled: readonly boolean[],
  selected: readonly boolean[],
  intent: "selected" | "first" | "last" = "selected",
) {
  if (intent === "last") return moveActiveIndex(enabled, -1, "End");
  if (intent === "selected") {
    const index = selected.findIndex((isSelected, at) => isSelected && enabled[at]);
    if (index >= 0) return index;
  }
  return moveActiveIndex(enabled, -1, "Home");
}

export function isTypeaheadKey(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}) {
  return (
    event.key.length === 1 &&
    event.key !== " " &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  );
}

export const TYPEAHEAD_RESET_MS = 600;

export function appendTypeahead(
  state: { query: string; at: number },
  char: string,
  now: number,
) {
  const query =
    now - state.at > TYPEAHEAD_RESET_MS ? char : `${state.query}${char}`;
  return { query: query.toLocaleLowerCase(), at: now };
}

export function findTypeaheadMatch(
  labels: readonly string[],
  enabled: readonly boolean[],
  query: string,
  current: number,
) {
  const needle = query.toLocaleLowerCase();
  if (!needle) return -1;
  const repeated = [...needle].every((char) => char === needle[0]);
  const count = labels.length;
  const matches = (index: number, text: string) =>
    enabled[index] && labels[index].toLocaleLowerCase().startsWith(text);
  const start = repeated || current < 0 ? current + 1 : current;
  for (let offset = 0; offset < count; offset += 1) {
    const index = (((start + offset) % count) + count) % count;
    if (matches(index, needle)) return index;
  }
  if (repeated && needle.length > 1) {
    for (let offset = 0; offset < count; offset += 1) {
      const index = (((current + 1 + offset) % count) + count) % count;
      if (matches(index, needle[0])) return index;
    }
  }
  return -1;
}

export type DropdownRect = {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
};

export type DropdownPlacement = {
  side: "top" | "bottom";
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
};

export const DROPDOWN_GAP = 6;
const VIEWPORT_MARGIN = 8;
const MIN_LIST_HEIGHT = 96;

export function resolveDropdownPlacement({
  anchor,
  viewport,
  contentHeight,
  minWidth = 0,
  align = "start",
  prefer = "bottom",
  maxHeight = 360,
}: {
  anchor: DropdownRect;
  viewport: { width: number; height: number; offsetTop?: number };
  contentHeight: number;
  minWidth?: number;
  align?: "start" | "end";
  prefer?: "top" | "bottom";
  maxHeight?: number;
}): DropdownPlacement {
  const viewTop = viewport.offsetTop || 0;
  const viewBottom = viewTop + viewport.height;
  const width = Math.min(
    Math.max(anchor.width, minWidth),
    viewport.width - VIEWPORT_MARGIN * 2,
  );
  const rawLeft = align === "end" ? anchor.right - width : anchor.left;
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rawLeft, viewport.width - width - VIEWPORT_MARGIN),
  );
  const below = viewBottom - anchor.bottom - DROPDOWN_GAP - VIEWPORT_MARGIN;
  const above = anchor.top - viewTop - DROPDOWN_GAP - VIEWPORT_MARGIN;
  const wanted = Math.min(contentHeight, maxHeight);
  const fitsPreferred = (prefer === "bottom" ? below : above) >= wanted;
  const side: "top" | "bottom" = fitsPreferred
    ? prefer
    : prefer === "bottom"
      ? above > below
        ? "top"
        : "bottom"
      : below > above
        ? "bottom"
        : "top";
  const room = side === "bottom" ? below : above;
  return {
    side,
    left,
    width,
    ...(side === "bottom"
      ? { top: anchor.bottom + DROPDOWN_GAP }
      : { bottom: viewport.height + viewTop - anchor.top + DROPDOWN_GAP }),
    maxHeight: Math.max(Math.min(maxHeight, room), Math.min(MIN_LIST_HEIGHT, maxHeight)),
  };
}
