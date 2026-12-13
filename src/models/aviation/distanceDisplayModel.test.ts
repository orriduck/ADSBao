import assert from "node:assert/strict";

import { formatNearbyDistanceDisplay } from "@/models/aviation/distanceDisplayModel";
import { test } from "vitest";

test("distanceDisplayModel", async () => {
  {
    const display = formatNearbyDistanceDisplay(9.3);

    assert.deepEqual(display, {
      value: 9,
      unit: "NM",
      text: null,
    });
  }

  {
    const display = formatNearbyDistanceDisplay(0.4);

    assert.deepEqual(display, {
      value: null,
      unit: "NM",
      text: "<1",
    });
  }

  {
    assert.equal(formatNearbyDistanceDisplay(null), null);
    assert.equal(formatNearbyDistanceDisplay("not-a-number"), null);
  }

  console.log("distanceDisplayModel.test.ts ok");
});
