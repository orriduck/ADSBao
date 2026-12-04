import {
  AIRPORT_MAP_FIT_ZOOM_MIN,
  AIRPORT_MAP_ZOOM_MIN,
} from "../../../config/aviation";

export enum AirportMapInteractionMode {
  AirportExploration = "airport-exploration",
  FlightTracking = "flight-tracking",
  UserLocationTracking = "user-location-tracking",
}

export function resolveAirportMapInteraction(mode: AirportMapInteractionMode) {
  const allowsDragging = mode === AirportMapInteractionMode.AirportExploration;

  return {
    allowsDragging,
    constrainsViewportToNearbyTraffic: allowsDragging,
    showsNearbyTrafficBoundary: allowsDragging,
    minZoom:
      mode === AirportMapInteractionMode.FlightTracking
        ? AIRPORT_MAP_FIT_ZOOM_MIN
        : AIRPORT_MAP_ZOOM_MIN,
  };
}
