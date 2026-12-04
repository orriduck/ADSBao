import assert from "node:assert/strict";
import {
  TRACKPAD_SCROLL_MAX_PX_PER_EVENT,
  TRACKPAD_SCROLL_ZOOM_PER_PX,
  WHEEL_GESTURE_GAP_MS,
  classifyWheelZoom,
  trackpadPinchZoomDelta,
  trackpadScrollZoomDelta,
  wheelDeltaYPx,
  wheelNotchZoomDelta,
} from "./wheelZoomModel";

const px = (deltaY: number) => ({ deltaMode: 0, deltaY });
const FIRST = Number.POSITIVE_INFINITY;

assert.equal(classifyWheelZoom(px(3), FIRST, null), "trackpad");
assert.equal(classifyWheelZoom(px(-12.5), FIRST, null), "trackpad");
assert.equal(classifyWheelZoom(px(100), FIRST, null), "notch", "Windows Chrome notch");
assert.equal(classifyWheelZoom(px(-120), FIRST, null), "notch");
assert.equal(classifyWheelZoom({ deltaMode: 1, deltaY: 3 }, FIRST, null), "notch", "Firefox lines");
assert.equal(classifyWheelZoom({ deltaMode: 2, deltaY: 1 }, FIRST, null), "notch");
assert.equal(
  classifyWheelZoom(px(4.000244140625), 10, "trackpad"),
  "notch",
  "macOS mouse notch, even inside a trackpad gesture",
);
assert.equal(classifyWheelZoom(px(-4.000244140625 * 3), FIRST, null), "notch");

assert.equal(
  classifyWheelZoom(px(90), 16, "trackpad"),
  "trackpad",
  "a fast trackpad flick stays continuous",
);
assert.equal(
  classifyWheelZoom(px(90), WHEEL_GESTURE_GAP_MS + 1, "trackpad"),
  "notch",
  "a large delta after a pause is a new notch",
);
assert.equal(classifyWheelZoom(px(8), 30, "notch"), "notch", "a notch gesture stays a notch");
assert.equal(classifyWheelZoom(px(8), WHEEL_GESTURE_GAP_MS + 1, "notch"), "trackpad");

assert.equal(wheelDeltaYPx(px(7)), 7);
assert.equal(wheelDeltaYPx({ deltaMode: 1, deltaY: 3 }), 48);
assert.equal(wheelDeltaYPx({ deltaMode: 2, deltaY: -1 }), -100);

assert.ok(trackpadScrollZoomDelta(-10) > 0, "scroll up zooms in");
assert.ok(trackpadScrollZoomDelta(10) < 0, "scroll down zooms out");
assert.equal(trackpadScrollZoomDelta(0) + 0, 0);
assert.equal(trackpadScrollZoomDelta(-20), 20 * TRACKPAD_SCROLL_ZOOM_PER_PX);
assert.equal(
  trackpadScrollZoomDelta(-1000),
  TRACKPAD_SCROLL_MAX_PX_PER_EVENT * TRACKPAD_SCROLL_ZOOM_PER_PX,
  "one event is capped",
);

{
  // A typical two-finger swipe: 40 events of 5-15 px, about 400 px in total.
  const swipe = Array.from({ length: 40 }, (_, i) => -(5 + (i % 3) * 5));
  const total = swipe.reduce((sum, delta) => sum + trackpadScrollZoomDelta(delta), 0);
  assert.ok(total >= 1 && total <= 2, `a normal swipe moves 1-2 zoom levels, got ${total}`);
}

assert.equal(wheelNotchZoomDelta(-100), 1, "one notch up is one zoom level in");
assert.equal(wheelNotchZoomDelta(-4.000244140625), 1, "macOS notch size does not matter");
assert.equal(wheelNotchZoomDelta(48), -1);
assert.equal(wheelNotchZoomDelta(0), 0);

assert.ok(trackpadPinchZoomDelta(-10) > 0, "pinch out zooms in");
assert.equal(trackpadPinchZoomDelta(10), -0.15);

console.log("wheelZoomModel.test.ts ok");
