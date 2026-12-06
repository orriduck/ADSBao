// One label rule for every map label (nearby airports, camera spots, aircraft
// callsigns): below MAP_LABEL_MIN_ZOOM labels are hidden, and at or above it a
// label that would overlap a higher-priority label is hidden instead of being
// pushed aside on a leader line.
export const MAP_LABEL_MIN_ZOOM = 9;
const MAP_LABEL_COLLISION_PADDING_PX = 3;

export const shouldShowMapLabelsForZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  return !Number.isFinite(numericZoom) || numericZoom >= MAP_LABEL_MIN_ZOOM;
};

export type MapLabelBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type MapLabelCandidate = {
  box: MapLabelBox;
  priority: number;
};

export const mapLabelBoxesOverlap = (
  a: MapLabelBox,
  b: MapLabelBox,
  paddingPx = MAP_LABEL_COLLISION_PADDING_PX,
) =>
  !(
    a.right + paddingPx < b.left ||
    b.right + paddingPx < a.left ||
    a.bottom + paddingPx < b.top ||
    b.bottom + paddingPx < a.top
  );

// Greedy placement: higher priority first, input order breaks ties. Returns the
// labels that stay visible, in placement order.
export function pickVisibleMapLabels<T extends MapLabelCandidate>(
  labels: readonly T[],
  paddingPx = MAP_LABEL_COLLISION_PADDING_PX,
): T[] {
  const ordered = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => b.label.priority - a.label.priority || a.index - b.index);
  const placed: T[] = [];
  for (const { label } of ordered) {
    if (placed.every((other) => !mapLabelBoxesOverlap(label.box, other.box, paddingPx))) {
      placed.push(label);
    }
  }
  return placed;
}
