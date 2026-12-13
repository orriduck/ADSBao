import { SLOW_AIRCRAFT_THRESHOLD_KT } from "@/utils/aircraftMotion";
import { hasStandardAirportCode } from "@/utils/airport";
import { shouldDeemphasizeAirportGroundTrafficForZoom } from "@/models/airport/airportMapZoomFeatures";
import { shouldShowMapLabelsForZoom } from "@/models/airport/mapLabelVisibility";

type AirportMapCoordinate = {
  icao?: unknown;
  icao24?: string;
  lat?: unknown;
  lon?: unknown;
  elevationFt?: unknown;
  [key: string]: unknown;
};

type AirportMapAircraft = AirportMapCoordinate;

type AirportMapFocalCenterOptions = AirportMapCoordinate;

type AirportMapInitialCenterOptions = {
  focalCenter?: AirportMapCoordinate | null;
  fallbackCenter?: AirportMapCoordinate | null;
  deferUntilFocal?: boolean;
};

type NearbyAirportLayerDisplayOptions = {
  nearbyAirports?: AirportMapCoordinate[];
  zoom?: unknown;
};

type VisibleAircraftOptions = {
  aircraft: AirportMapAircraft[];
  zoom?: unknown;
};

export const isLightMapTheme = (theme: unknown) =>
  theme === "light";

const isKnownMapTheme = (theme: unknown) =>
  theme === "light" || theme === "dark";

export const resolveDocumentTheme = (documentElement: Pick<Element, "getAttribute"> | null | undefined) => {
  const theme = documentElement?.getAttribute("data-theme");
  return isKnownMapTheme(theme) ? theme : "dark";
};

export const getMapOverlayTheme = (theme: unknown) =>
  theme === "light"
    ? {
        labelShadowColor: "var(--map-label-shadow)",
        attributionColor: "var(--map-attribution)",
      }
    : {
        labelShadowColor: "var(--map-label-shadow)",
        attributionColor: "var(--map-attribution)",
      };

// Only label airports that carry a real 4-letter ICAO code (no digits) or
// 3-letter IATA code without a local/synthetic identifier. OpenAIP and FAA
// also return small local-code fields ("NH67", "6MA2", "K1B6", "US0370") that
// clutter the map without being standard airports.
export const resolveNearbyAirportLayerDisplay = ({
  nearbyAirports = [],
  zoom,
}: NearbyAirportLayerDisplayOptions = {}) => ({
  airports: (Array.isArray(nearbyAirports) ? nearbyAirports : []).filter(
    hasStandardAirportCode,
  ),
  showAirportBadges: shouldShowMapLabelsForZoom(zoom),
  showRunwayBadges: false,
});

const toFiniteCoordinate = (value: unknown) => {
  if (value == null || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const toFiniteNumber = (value: unknown) => {
  if (value == null || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

export const resolveAirportMapFocalCenter = ({ lat, lon }: AirportMapFocalCenterOptions = {}) => {
  const focalLat = toFiniteCoordinate(lat);
  const focalLon = toFiniteCoordinate(lon);
  if (focalLat == null || focalLon == null) return null;
  return { lat: focalLat, lon: focalLon };
};

export const resolveAirportMapInitialCenter = ({
  focalCenter = null,
  fallbackCenter = null,
  deferUntilFocal = false,
}: AirportMapInitialCenterOptions = {}) => {
  if (focalCenter) return focalCenter;
  if (deferUntilFocal) return null;
  return resolveAirportMapFocalCenter({
    lat: fallbackCenter?.lat,
    lon: fallbackCenter?.lon,
  });
};

const isSlowAirportTraffic = (aircraft: AirportMapAircraft) =>
  aircraft.onGround === true ||
  (toFiniteNumber(aircraft.velocity) ?? 0) < SLOW_AIRCRAFT_THRESHOLD_KT;

export const getVisibleAircraft = ({
  aircraft,
  zoom,
}: VisibleAircraftOptions) => {
  if (!shouldDeemphasizeAirportGroundTrafficForZoom(zoom)) {
    return aircraft.filter((ac) => ac.lat != null && ac.lon != null);
  }

  return aircraft.flatMap((ac) => {
    if (ac.lat == null || ac.lon == null) return [];
    const secondary = isSlowAirportTraffic(ac);
    return secondary ? [{ ...ac, _airportGroundTrafficSecondary: true }] : [ac];
  });
};
