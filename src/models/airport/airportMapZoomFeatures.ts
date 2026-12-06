import {
  ZOOM_AIRPORT,
  ZOOM_APPROACH,
  ZOOM_DETAIL,
} from "@/utils/airportMapDisplay";

type AirportMapZoomFeatures = {
  showAirportAreaCount: boolean;
  showNearbyAirportRunways: boolean;
  showRangeRingLabels: boolean;
  showRunwayEndLabels: boolean;
};

const AIRPORT_MAP_ZOOM_FEATURE_DEFAULTS: AirportMapZoomFeatures = Object.freeze({
  showAirportAreaCount: false,
  showNearbyAirportRunways: true,
  showRangeRingLabels: false,
  showRunwayEndLabels: false,
});

const AIRPORT_MAP_ZOOM_FEATURES_BY_LEVEL: Record<number, AirportMapZoomFeatures> = Object.freeze({
  [ZOOM_APPROACH]: Object.freeze({
    showAirportAreaCount: true,
    showNearbyAirportRunways: true,
    showRangeRingLabels: false,
    showRunwayEndLabels: false,
  }),
  [ZOOM_AIRPORT]: Object.freeze({
    showAirportAreaCount: true,
    showNearbyAirportRunways: true,
    showRangeRingLabels: true,
    showRunwayEndLabels: false,
  }),
  [ZOOM_DETAIL]: Object.freeze({
    showAirportAreaCount: false,
    showNearbyAirportRunways: true,
    showRangeRingLabels: true,
    showRunwayEndLabels: true,
  }),
});

const airportMapZoomFeaturesFor = (zoom: unknown): AirportMapZoomFeatures =>
  AIRPORT_MAP_ZOOM_FEATURES_BY_LEVEL[Number(zoom)] ??
  AIRPORT_MAP_ZOOM_FEATURE_DEFAULTS;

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
