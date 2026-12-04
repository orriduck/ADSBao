import assert from "node:assert/strict";
import { AIRPORT_MAP_ZOOM_MIN } from "../../../config/aviation";
import {
  MAP_LABEL_MIN_ZOOM,
  mapLabelBoxesOverlap,
  pickVisibleMapLabels,
  shouldShowMapLabelsForZoom,
} from "./mapLabelVisibility";

const box = (left: number, top: number, width = 40, height = 12) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

assert.equal(MAP_LABEL_MIN_ZOOM, 9);
assert.ok(
  MAP_LABEL_MIN_ZOOM <= AIRPORT_MAP_ZOOM_MIN,
  "labels stay on across the whole airport-map zoom range",
);
assert.equal(shouldShowMapLabelsForZoom(9), true);
assert.equal(shouldShowMapLabelsForZoom(11), true);
assert.equal(shouldShowMapLabelsForZoom(8.99), false);
assert.equal(shouldShowMapLabelsForZoom(4), false);
assert.equal(shouldShowMapLabelsForZoom(undefined), true);
assert.equal(shouldShowMapLabelsForZoom("not a zoom"), true);

assert.equal(mapLabelBoxesOverlap(box(0, 0), box(30, 4)), true);
assert.equal(mapLabelBoxesOverlap(box(0, 0), box(42, 0)), true, "padding counts");
assert.equal(mapLabelBoxesOverlap(box(0, 0), box(44, 0)), false);
assert.equal(mapLabelBoxesOverlap(box(0, 0), box(0, 16)), false);
assert.equal(mapLabelBoxesOverlap(box(0, 0), box(44, 0), 0), false);

{
  const a = { id: "a", box: box(0, 0), priority: 0 };
  const b = { id: "b", box: box(20, 2), priority: 0 };
  const c = { id: "c", box: box(100, 0), priority: 0 };
  assert.deepEqual(
    pickVisibleMapLabels([a, b, c]).map((label) => label.id),
    ["a", "c"],
    "input order breaks ties; the later overlapping label hides",
  );
}

{
  const nearby = { id: "nearby", box: box(0, 0), priority: 1 };
  const selected = { id: "selected", box: box(20, 2), priority: 10 };
  assert.deepEqual(
    pickVisibleMapLabels([nearby, selected]).map((label) => label.id),
    ["selected"],
    "a higher-priority label wins even when it comes later",
  );
}

{
  // A hidden label does not block a third label it overlaps.
  const a = { id: "a", box: box(0, 0), priority: 2 };
  const b = { id: "b", box: box(30, 0), priority: 1 };
  const c = { id: "c", box: box(60, 0), priority: 0 };
  assert.deepEqual(
    pickVisibleMapLabels([a, b, c]).map((label) => label.id),
    ["a", "c"],
  );
}

assert.deepEqual(pickVisibleMapLabels([]), []);

console.log("mapLabelVisibility.test.ts ok");
