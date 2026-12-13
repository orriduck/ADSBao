import assert from "node:assert/strict";

import {
  resolveActiveAirspaceIndex,
  resolveAirspaceSwipeDeck,
  resolvePagerKeyIndex,
  resolvePagerPillBox,
  resolveSwipeAxis,
  resolveSwipeIndex,
  resolveSwipeTrackX,
  resolveSwipeVelocity,
  uniqueAirspaces,
} from "./airspacePagerModel";
import { test } from "vitest";

test("airspacePagerModel", async () => {
  {
    const options = uniqueAirspaces([
      { id: "a", name: "A" },
      { id: "a", name: "A again" },
      { id: "", name: "B" },
      { id: "", name: "" },
      { id: "c", name: "C" },
    ]);
    assert.deepEqual(options.map((option) => option.name), ["A", "B", "C"]);
    assert.deepEqual(uniqueAirspaces(null), []);

    assert.equal(resolveActiveAirspaceIndex(options, "c"), 2);
    assert.equal(resolveActiveAirspaceIndex(options, "missing"), 0);
    assert.equal(resolveActiveAirspaceIndex(options, ""), 0);
  }

  {
    assert.equal(resolvePagerKeyIndex("ArrowRight", 0, 3), 1);
    assert.equal(resolvePagerKeyIndex("ArrowRight", 2, 3), 2);
    assert.equal(resolvePagerKeyIndex("ArrowLeft", 0, 3), 0);
    assert.equal(resolvePagerKeyIndex("ArrowLeft", 2, 3), 1);
    assert.equal(resolvePagerKeyIndex("Home", 2, 3), 0);
    assert.equal(resolvePagerKeyIndex("End", 0, 3), 2);
    assert.equal(resolvePagerKeyIndex("Enter", 0, 3), null);
    assert.equal(resolvePagerKeyIndex("ArrowRight", 0, 1), null);
  }

  {
    assert.deepEqual(
      resolvePagerPillBox({ x: 32, y: 0, width: 16, height: 24 }, 16, 6),
      { x: 32, y: 9, width: 16, height: 6 },
    );
    assert.deepEqual(
      resolvePagerPillBox({ x: 0, y: 0, width: 14, height: 20 }, 18, 5),
      { x: -2, y: 7.5, width: 18, height: 5 },
    );
  }

  {
    assert.equal(resolveSwipeAxis(4, 3), null);
    assert.equal(resolveSwipeAxis(12, 5), "x");
    assert.equal(resolveSwipeAxis(-12, 5), "x");
    assert.equal(resolveSwipeAxis(5, 12), "y");
  }

  {
    assert.equal(resolveSwipeTrackX(-150, 3, 300), -150);
    assert.equal(resolveSwipeTrackX(100, 3, 300), 30);
    assert.equal(resolveSwipeTrackX(-700, 3, 300), -630);
  }

  {
    assert.equal(resolveSwipeVelocity([]), 0);
    assert.equal(resolveSwipeVelocity([{ t: 0, x: 0 }]), 0);
    assert.equal(
      resolveSwipeVelocity([
        { t: 0, x: 500 },
        { t: 200, x: 300 },
        { t: 250, x: 250 },
        { t: 300, x: 200 },
      ]),
      -1,
    );
  }

  {
    const release = { fromIndex: 1, count: 3, width: 300 };
    // Slow drags settle on the nearest page.
    assert.equal(resolveSwipeIndex({ ...release, dx: -100, velocity: 0 }), 1);
    assert.equal(resolveSwipeIndex({ ...release, dx: -200, velocity: 0 }), 2);
    assert.equal(resolveSwipeIndex({ ...release, dx: 200, velocity: 0 }), 0);
    // A flick moves one page even when short; a flick against the drag does not.
    assert.equal(resolveSwipeIndex({ ...release, dx: -40, velocity: -0.6 }), 2);
    assert.equal(resolveSwipeIndex({ ...release, dx: 40, velocity: 0.6 }), 0);
    assert.equal(resolveSwipeIndex({ ...release, dx: -40, velocity: 0.6 }), 1);
    // The ends clamp.
    assert.equal(resolveSwipeIndex({ ...release, fromIndex: 2, dx: -280, velocity: -1 }), 2);
    assert.equal(resolveSwipeIndex({ ...release, fromIndex: 0, dx: 280, velocity: 1 }), 0);
  }

  {
    // The deck follows the selected airspace, and a swipe selects the airspace
    // the page dots and the map then show.
    const airspaces = [
      { id: "b", name: "Class B" },
      { id: "c", name: "Class C" },
      { id: "r", name: "Restricted" },
    ];
    const selected: string[] = [];
    const deck = resolveAirspaceSwipeDeck(airspaces[1], airspaces, "c", (id) => selected.push(id));
    assert.equal(deck.activeIndex, 1);
    const next = resolveSwipeIndex({
      fromIndex: deck.activeIndex,
      count: deck.airspaces.length,
      dx: -220,
      velocity: -0.1,
      width: 300,
    });
    deck.onSelectIndex(next);
    assert.deepEqual(selected, ["r"]);
    assert.equal(resolveAirspaceSwipeDeck(null, airspaces, "r", null).activeIndex, 2);

    const single = resolveAirspaceSwipeDeck({ id: "only" }, null, "", null);
    assert.deepEqual(single.airspaces, [{ id: "only" }]);
    assert.deepEqual(resolveAirspaceSwipeDeck(null, null, "", null).airspaces, []);
  }

  console.log("airspacePagerModel.test.ts ok");
});
