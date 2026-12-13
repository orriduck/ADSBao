import assert from "node:assert/strict";
import { test } from "vitest";

import {
  appendTypeahead,
  findTypeaheadMatch,
  initialActiveIndex,
  isNavigationKey,
  isTypeaheadKey,
  moveActiveIndex,
  resolveDropdownPlacement,
  TYPEAHEAD_RESET_MS,
} from "./dropdownModel";

const ALL_ENABLED = [true, true, true, true];

test("arrow keys wrap and skip disabled options", () => {
  const enabled = [true, false, true, true];
  assert.equal(moveActiveIndex(enabled, 0, "ArrowDown"), 2);
  assert.equal(moveActiveIndex(enabled, 3, "ArrowDown"), 0);
  assert.equal(moveActiveIndex(enabled, 0, "ArrowUp"), 3);
  assert.equal(moveActiveIndex(enabled, 2, "ArrowUp"), 0);
});

test("Home and End go to the first and last enabled option", () => {
  const enabled = [false, true, true, false];
  assert.equal(moveActiveIndex(enabled, 2, "Home"), 1);
  assert.equal(moveActiveIndex(enabled, 1, "End"), 2);
});

test("arrow keys with no active option start at either end", () => {
  assert.equal(moveActiveIndex(ALL_ENABLED, -1, "ArrowDown"), 0);
  assert.equal(moveActiveIndex(ALL_ENABLED, -1, "ArrowUp"), 3);
  assert.equal(moveActiveIndex([false, false], -1, "ArrowDown"), -1);
});

test("opening starts on the selected option, else the first", () => {
  assert.equal(initialActiveIndex(ALL_ENABLED, [false, false, true, false]), 2);
  assert.equal(initialActiveIndex(ALL_ENABLED, [false, false, false, false]), 0);
  assert.equal(
    initialActiveIndex([true, true, false, true], [false, false, true, false]),
    0,
  );
  assert.equal(initialActiveIndex(ALL_ENABLED, [true, false, false, false], "last"), 3);
});

test("only navigation keys move the active option", () => {
  assert.equal(isNavigationKey("ArrowDown"), true);
  assert.equal(isNavigationKey("End"), true);
  assert.equal(isNavigationKey("Enter"), false);
});

test("type-ahead accepts printable characters without modifiers", () => {
  assert.equal(isTypeaheadKey({ key: "a" }), true);
  assert.equal(isTypeaheadKey({ key: "中" }), true);
  assert.equal(isTypeaheadKey({ key: " " }), false);
  assert.equal(isTypeaheadKey({ key: "Enter" }), false);
  assert.equal(isTypeaheadKey({ key: "a", metaKey: true }), false);
});

test("type-ahead buffer grows quickly and resets after a pause", () => {
  let state = { query: "", at: 0 };
  state = appendTypeahead(state, "B", 1000);
  state = appendTypeahead(state, "e", 1100);
  assert.equal(state.query, "be");
  state = appendTypeahead(state, "a", 1100 + TYPEAHEAD_RESET_MS + 1);
  assert.equal(state.query, "a");
});

test("type-ahead finds a prefix match after the active option", () => {
  const labels = ["All", "A5", "BE20", "BE35", "C172"];
  const enabled = labels.map(() => true);
  assert.equal(findTypeaheadMatch(labels, enabled, "b", 0), 2);
  assert.equal(findTypeaheadMatch(labels, enabled, "be3", 2), 3);
  assert.equal(findTypeaheadMatch(labels, enabled, "c", 4), 4);
  assert.equal(findTypeaheadMatch(labels, enabled, "z", 0), -1);
});

test("repeating one letter cycles through its matches", () => {
  const labels = ["BE20", "BE35", "C172", "BN2P"];
  const enabled = labels.map(() => true);
  assert.equal(findTypeaheadMatch(labels, enabled, "b", 0), 1);
  assert.equal(findTypeaheadMatch(labels, enabled, "bb", 1), 3);
  assert.equal(findTypeaheadMatch(labels, enabled, "bbb", 3), 0);
});

test("type-ahead skips disabled options", () => {
  const labels = ["Alpha", "Bravo", "Beta"];
  assert.equal(findTypeaheadMatch(labels, [true, false, true], "b", 0), 2);
});

const viewport = { width: 390, height: 844 };

test("placement opens below the trigger when there is room", () => {
  const placement = resolveDropdownPlacement({
    anchor: { left: 20, right: 180, top: 100, bottom: 148, width: 160 },
    viewport,
    contentHeight: 200,
    minWidth: 220,
  });
  assert.equal(placement.side, "bottom");
  assert.equal(placement.top, 154);
  assert.equal(placement.left, 20);
  assert.equal(placement.width, 220);
  assert.equal(placement.maxHeight, 360);
});

test("placement flips above when the space below is too small", () => {
  const placement = resolveDropdownPlacement({
    anchor: { left: 20, right: 180, top: 700, bottom: 748, width: 160 },
    viewport,
    contentHeight: 300,
  });
  assert.equal(placement.side, "top");
  assert.equal(placement.bottom, 844 - 700 + 6);
  assert.equal(placement.top, undefined);
});

test("placement keeps the card inside the screen edges", () => {
  const endAligned = resolveDropdownPlacement({
    anchor: { left: 340, right: 382, top: 10, bottom: 54, width: 42 },
    viewport,
    contentHeight: 100,
    minWidth: 200,
    align: "end",
  });
  assert.equal(endAligned.left, 382 - 200);
  const overflow = resolveDropdownPlacement({
    anchor: { left: 300, right: 380, top: 10, bottom: 54, width: 80 },
    viewport,
    contentHeight: 100,
    minWidth: 240,
  });
  assert.equal(overflow.left, 390 - 240 - 8);
  const tooWide = resolveDropdownPlacement({
    anchor: { left: 0, right: 390, top: 10, bottom: 54, width: 390 },
    viewport,
    contentHeight: 100,
  });
  assert.equal(tooWide.width, 390 - 16);
});

test("placement limits the list to the room on its side", () => {
  const placement = resolveDropdownPlacement({
    anchor: { left: 20, right: 180, top: 300, bottom: 348, width: 160 },
    viewport: { width: 390, height: 500 },
    contentHeight: 600,
  });
  assert.equal(placement.side, "top");
  assert.equal(placement.maxHeight, 300 - 6 - 8);
});
