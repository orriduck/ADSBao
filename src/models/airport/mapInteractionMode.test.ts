import assert from "node:assert/strict";
import { test } from "vitest";
import {
  AIRPORT_MAP_FIT_ZOOM_MIN,
  AIRPORT_MAP_ZOOM_MIN,
} from "@/config/aviation";
import {
  AirportMapInteractionMode,
  resolveAirportMapInteraction,
} from "@/models/airport/mapInteractionMode";

test("airport exploration keeps bounded map dragging enabled", () => {
  assert.deepEqual(
    resolveAirportMapInteraction(AirportMapInteractionMode.AirportExploration),
    {
      allowsDragging: true,
      constrainsViewportToNearbyTraffic: true,
      showsNearbyTrafficBoundary: true,
      minZoom: AIRPORT_MAP_ZOOM_MIN,
    },
  );
});

test("flight tracking locks the map view", () => {
  assert.deepEqual(
    resolveAirportMapInteraction(AirportMapInteractionMode.FlightTracking),
    {
      allowsDragging: false,
      constrainsViewportToNearbyTraffic: false,
      showsNearbyTrafficBoundary: false,
      minZoom: AIRPORT_MAP_FIT_ZOOM_MIN,
    },
  );
});

test("Here locks the viewport to the GPS position without a draggable boundary", () => {
  assert.deepEqual(
    resolveAirportMapInteraction(AirportMapInteractionMode.UserLocationTracking),
    {
      allowsDragging: false,
      constrainsViewportToNearbyTraffic: false,
      showsNearbyTrafficBoundary: false,
      minZoom: AIRPORT_MAP_ZOOM_MIN,
    },
  );
});

test("airport views cap zoom-out at zoom 9 while flight routes can fit continents", () => {
  assert.equal(AIRPORT_MAP_ZOOM_MIN, 9);
  assert.ok(AIRPORT_MAP_FIT_ZOOM_MIN < AIRPORT_MAP_ZOOM_MIN);
});
