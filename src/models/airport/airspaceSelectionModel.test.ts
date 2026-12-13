import assert from "node:assert/strict";

import {
  resolveAirspaceClientPoint,
  resolveClickedAirspaceIds,
} from "@/models/airport/airspaceSelectionModel";
import { test } from "vitest";

test("airspaceSelectionModel", async () => {
  const baseFeature = {
    type: "Feature",
    properties: { id: "base" },
    geometry: {
      type: "Polygon",
      coordinates: [[
        [-72, 42],
        [-70, 42],
        [-70, 44],
        [-72, 44],
        [-72, 42],
      ]],
    },
  };

  const innerFeature = {
    type: "Feature",
    properties: { id: "inner" },
    geometry: {
      type: "Polygon",
      coordinates: [[
        [-71.5, 42.5],
        [-70.5, 42.5],
        [-70.5, 43.5],
        [-71.5, 43.5],
        [-71.5, 42.5],
      ]],
    },
  };

  {
    const point = resolveAirspaceClientPoint({
      changedTouches: [{ clientX: 41, clientY: 72 }],
    });

    assert.deepEqual(point, { x: 41, y: 72 });
  }

  {
    const point = resolveAirspaceClientPoint({
      clientX: 120,
      clientY: 240,
    });

    assert.deepEqual(point, { x: 120, y: 240 });
  }

  {
    const ids = resolveClickedAirspaceIds({
      hitIds: [],
      features: [baseFeature, innerFeature],
      latlng: { lat: 43, lng: -71 },
      clickedId: "",
      selectableAirspaceIds: new Set(["base", "inner"]),
    });

    assert.deepEqual(ids, ["inner", "base"]);
  }

  {
    const ids = resolveClickedAirspaceIds({
      hitIds: ["base"],
      features: [baseFeature, innerFeature],
      latlng: { lat: 43, lng: -71 },
      clickedId: "base",
      selectableAirspaceIds: new Set(["base", "inner"]),
    });

    assert.deepEqual(ids, ["base", "inner"]);
  }

  console.log("airspaceSelectionModel.test.ts ok");
});
