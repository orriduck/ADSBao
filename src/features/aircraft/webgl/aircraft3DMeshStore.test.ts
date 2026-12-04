import assert from "node:assert/strict";
import test from "node:test";

import { computeSpreadDirections } from "./aircraft3DMeshStore";

test("spread directions point out of the silhouette", () => {
  // A wall facing +X shares its top edge with a cap facing +Z.
  const positions = new Float32Array([
    1, 0, 0, 1, 1, 0, 1, 0, 0, // cap vertices at x = 1, plus one duplicate
    0, 0, 0,
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 1, 0, 0,
    0, 0, 1,
  ]);
  const spread = computeSpreadDirections(positions, normals);
  assert.deepEqual(Array.from(spread.slice(0, 2)), [1, 0], "shares a wall vertex");
  assert.deepEqual(Array.from(spread.slice(2, 4)), [0, 0], "cap-only vertex");
  assert.deepEqual(Array.from(spread.slice(4, 6)), [1, 0]);
  assert.deepEqual(Array.from(spread.slice(6, 8)), [0, 0]);
});
