import {
  ZOOM_AIRPORT,
  ZOOM_APPROACH,
  ZOOM_DETAIL,
} from "../../../utils/airportMapDisplay";

type AirportMapZoomFeatures = {
  showAirportAreaCount: boolean;
  showNearbyAirportRunways: boolean;
  showRangeRingLabels: boolean;
  showRunwayEndLabels: boolean;
  showCandidateWatchingSpotDetails: boolean;
  showCandidateWatchingSpotBadges: boolean;
};

const AIRPORT_MAP_ZOOM_FEATURE_DEFAULTS: AirportMapZoomFeatures = Object.freeze({
  showAirportAreaCount: false,
  showNearbyAirportRunways: true,
  showRangeRingLabels: false,
  showRunwayEndLabels: false,
  showCandidateWatchingSpotDetails: true,
  showCandidateWatchingSpotBadges: true,
});

const AIRPORT_MAP_ZOOM_FEATURES_BY_LEVEL: Record<number, AirportMapZoomFeatures> = Object.freeze({
  [ZOOM_APPROACH]: Object.freeze({
    showAirportAreaCount: true,
    showNearbyAirportRunways: true,
    showRangeRingLabels: false,
    showRunwayEndLabels: false,
    showCandidateWatchingSpotDetails: true,
    showCandidateWatchingSpotBadges: false,
  }),
  [ZOOM_AIRPORT]: Object.freeze({
    showAirportAreaCount: true,
    showNearbyAirportRunways: true,
    showRangeRingLabels: true,
    showRunwayEndLabels: false,
    showCandidateWatchingSpotDetails: true,
    showCandidateWatchingSpotBadges: true,
  }),
  [ZOOM_DETAIL]: Object.freeze({
    showAirportAreaCount: false,
    showNearbyAirportRunways: true,
    showRangeRingLabels: true,
    showRunwayEndLabels: true,
    showCandidateWatchingSpotDetails: true,
    showCandidateWatchingSpotBadges: true,
  }),
});

const airportMapZoomFeaturesFor = (zoom: unknown): AirportMapZoomFeatures =>
  AIRPORT_MAP_ZOOM_FEATURES_BY_LEVEL[Number(zoom)] ??
  AIRPORT_MAP_ZOOM_FEATURE_DEFAULTS;

// Below this zoom the nearby-airport badges overlap so much that the collision
// layer fans them out on long leader lines across the map, so they are hidden.
export const NEARBY_AIRPORT_LABEL_MIN_ZOOM = 9;

export const shouldShowNearbyAirportLabelsForZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  return !Number.isFinite(numericZoom) || numericZoom >= NEARBY_AIRPORT_LABEL_MIN_ZOOM;
};

export const shouldDeemphasizeAirportGroundTrafficForZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  return Number.isFinite(numericZoom) && numericZoom < 12;
};

export const shouldShowAirportAreaCountForZoom = (zoom: unknown) =>
  airportMapZoomFeaturesFor(zoom).showAirportAreaCount;

export const shouldShowNearbyAirportRunwaysForZoom = (zoom: unknown) =>
  airportMapZoomFeaturesFor(zoom).showNearbyAirportRunways;

export const shouldShowRunwayEndLabelsForZoom = (zoom: unknown) =>
  airportMapZoomFeaturesFor(zoom).showRunwayEndLabels;

export const shouldShowCandidateWatchingSpotDetailsForZoom = (zoom: unknown) =>
  airportMapZoomFeaturesFor(zoom).showCandidateWatchingSpotDetails;

export const shouldUseCandidateWatchingSpotBadgesForZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  if (Number.isFinite(numericZoom)) return numericZoom > ZOOM_APPROACH;
  return airportMapZoomFeaturesFor(zoom).showCandidateWatchingSpotBadges;
};
