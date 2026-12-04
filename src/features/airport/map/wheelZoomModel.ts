export type WheelZoomKind = "trackpad" | "notch";

type WheelSample = { deltaMode: number; deltaY: number };

// Chrome and Safari on macOS report each mouse-wheel notch as a multiple of
// this value (the same test Mapbox GL uses).
const MAC_WHEEL_NOTCH_DELTA = 4.000244140625;
const WHEEL_NOTCH_MIN_PX = 50;
export const WHEEL_GESTURE_GAP_MS = 200;
export const TRACKPAD_SCROLL_ZOOM_PER_PX = 1 / 200;
export const TRACKPAD_SCROLL_MAX_PX_PER_EVENT = 50;
const TRACKPAD_PINCH_ZOOM_PER_PX = 0.015;
const WHEEL_NOTCH_ZOOM_STEP = 1;

const DOM_DELTA_LINE = 1;
const DOM_DELTA_PAGE = 2;

export const wheelDeltaYPx = ({ deltaMode, deltaY }: WheelSample) =>
  deltaY * (deltaMode === DOM_DELTA_LINE ? 16 : deltaMode === DOM_DELTA_PAGE ? 100 : 1);

// A trackpad sends a dense stream of small pixel deltas; a mouse wheel sends
// line deltas or one large pixel delta per notch. Events less than
// WHEEL_GESTURE_GAP_MS apart keep the kind of the gesture they belong to.
export function classifyWheelZoom(
  event: WheelSample,
  msSincePrevious: number,
  previousKind: WheelZoomKind | null,
): WheelZoomKind {
  if (event.deltaMode !== 0) return "notch";
  const magnitude = Math.abs(event.deltaY);
  if (magnitude > 0 && magnitude % MAC_WHEEL_NOTCH_DELTA === 0) return "notch";
  if (previousKind && msSincePrevious < WHEEL_GESTURE_GAP_MS) return previousKind;
  return magnitude >= WHEEL_NOTCH_MIN_PX ? "notch" : "trackpad";
}

// Positive deltaY scrolls down, which zooms out, as Leaflet's wheel zoom does.
export const trackpadScrollZoomDelta = (deltaYPx: number) =>
  -Math.max(
    -TRACKPAD_SCROLL_MAX_PX_PER_EVENT,
    Math.min(TRACKPAD_SCROLL_MAX_PX_PER_EVENT, deltaYPx),
  ) * TRACKPAD_SCROLL_ZOOM_PER_PX;

export const wheelNotchZoomDelta = (deltaYPx: number) =>
  deltaYPx === 0 ? 0 : -Math.sign(deltaYPx) * WHEEL_NOTCH_ZOOM_STEP;

export const trackpadPinchZoomDelta = (deltaYPx: number) =>
  -deltaYPx * TRACKPAD_PINCH_ZOOM_PER_PX;
