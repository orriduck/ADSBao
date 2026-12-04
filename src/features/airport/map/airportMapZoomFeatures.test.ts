import assert from "node:assert/strict";

import {
  ZOOM_AIRPORT,
  ZOOM_APPROACH,
  ZOOM_DETAIL,
} from "../../../utils/airportMapDisplay";
import {
  shouldDeemphasizeAirportGroundTrafficForZoom,
  shouldShowAirportAreaCountForZoom,
  shouldShowNearbyAirportRunwaysForZoom,
  shouldShowRunwayEndLabelsForZoom,
  shouldShowCandidateWatchingSpotDetailsForZoom,
  shouldUseCandidateWatchingSpotBadgesForZoom,
  shouldShowNearbyAirportLabelsForZoom,
  NEARBY_AIRPORT_LABEL_MIN_ZOOM,
} from "./airportMapZoomFeatures";
import { resolveNearbyAirportLayerDisplay } from "./airportMapModel";
import { AIRPORT_MAP_ZOOM_MIN } from "../../../config/aviation";

assert.equal(shouldDeemphasizeAirportGroundTrafficForZoom(ZOOM_APPROACH), true);
assert.equal(shouldDeemphasizeAirportGroundTrafficForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldDeemphasizeAirportGroundTrafficForZoom(ZOOM_DETAIL), false);
assert.equal(shouldShowAirportAreaCountForZoom(ZOOM_APPROACH), true);
assert.equal(shouldShowAirportAreaCountForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldShowNearbyAirportRunwaysForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldShowRunwayEndLabelsForZoom(ZOOM_DETAIL), true);
assert.equal(shouldShowCandidateWatchingSpotDetailsForZoom(ZOOM_APPROACH), true);
assert.equal(shouldShowCandidateWatchingSpotDetailsForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldShowCandidateWatchingSpotDetailsForZoom(ZOOM_DETAIL), true);
assert.equal(shouldUseCandidateWatchingSpotBadgesForZoom(ZOOM_APPROACH), false);
assert.equal(shouldUseCandidateWatchingSpotBadgesForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldUseCandidateWatchingSpotBadgesForZoom(ZOOM_DETAIL), true);
assert.equal(shouldUseCandidateWatchingSpotBadgesForZoom(9), false);
assert.equal(shouldDeemphasizeAirportGroundTrafficForZoom(11.9), true);
assert.equal(shouldDeemphasizeAirportGroundTrafficForZoom(12), false);
assert.equal(shouldShowAirportAreaCountForZoom(12), false);
assert.equal(shouldShowNearbyAirportRunwaysForZoom(12), true);
assert.equal(shouldShowCandidateWatchingSpotDetailsForZoom(12), true);
assert.equal(shouldUseCandidateWatchingSpotBadgesForZoom(12), true);

assert.equal(NEARBY_AIRPORT_LABEL_MIN_ZOOM, 9);
assert.ok(
  NEARBY_AIRPORT_LABEL_MIN_ZOOM <= AIRPORT_MAP_ZOOM_MIN,
  "airport labels stay visible across the whole airport-map zoom range",
);
assert.equal(shouldShowNearbyAirportLabelsForZoom(ZOOM_AIRPORT), true);
assert.equal(shouldShowNearbyAirportLabelsForZoom(9), true);
assert.equal(shouldShowNearbyAirportLabelsForZoom(8.75), false);
assert.equal(shouldShowNearbyAirportLabelsForZoom(6.5), false);
assert.equal(shouldShowNearbyAirportLabelsForZoom(undefined), true);
assert.equal(
  resolveNearbyAirportLayerDisplay({ nearbyAirports: [{ icao: "KORH" }], zoom: 7 })
    .showAirportBadges,
  false,
);
assert.equal(
  resolveNearbyAirportLayerDisplay({ nearbyAirports: [{ icao: "KORH" }], zoom: 11 })
    .showAirportBadges,
  true,
);
console.log("airportMapZoomFeatures.test.ts ok");
