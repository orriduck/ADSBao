import assert from "node:assert/strict";

import {
  resolveActiveAirspaceIndex,
  resolvePagerKeyIndex,
  resolvePagerPillBox,
  uniqueAirspaces,
} from "./airspacePagerModel";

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

console.log("airspacePagerModel.test.ts ok");
