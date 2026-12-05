import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { CSSProperties } from "react";
import AirportSidebar from "@/components/sidebar/AirportSidebar";
import AirportExplorerDesktopSidebar from "./AirportExplorerDesktopSidebar";
import CandidateWatchingSpotNavigationModal from "./CandidateWatchingSpotNavigationModal";
import {
  MapLoadingFallback,
  useMapLoadingOverlayText,
} from "@/components/map/MapLoadingOverlay";
import {
  ExplorerUiProvider,
  useExplorerUi,
} from "@/components/explorer/ExplorerUiContext";
import ExplorerMapMenu from "@/components/explorer/ExplorerMapMenu";
import MobilePrimaryContextPill from "@/components/explorer/MobilePrimaryContextPill";
import MobileSecondarySheet from "@/components/explorer/MobileSecondarySheet";
import { getAircraftIdentity } from "@/features/airport/context/airportContextUiModel";
import { resolveMobileSheetSelectionTransition } from "@/features/airport/explorer/mobileSecondaryViewModel";
import {
  resolveAirportExplorerSelection,
  resolveAirportProfile,
} from "@/features/airport/explorer/airportExplorerModel";
import { useAirportExplorerData } from "@/features/airport/explorer/useAirportExplorerData";
import { AirportMapInteractionMode } from "@/features/airport/map/mapInteractionMode";
import { useNearbyAirports } from "@/hooks/useNearbyAirports";
import { shouldShowNearMeSidebarLoading } from "@/features/airport/nearby/nearMeRefreshModel";
import { SelectedAircraftTraceProvider } from "../../aircraft/trace/SelectedAircraftTraceContext";
import {
  areCriticalLoadingRequestsSettled,
  resolveAircraftLoadingOverlayState,
} from "@/features/aircraft/positions/aircraftLoadingOverlayModel";
import {
  buildUserLocationVisualTraffic,
  getUserLocationVisualTrafficStatusAnimationKey,
  getUserLocationVisualTrafficStatusLineKey,
  type UserLocationVisualTrafficItem,
} from "@/features/airport/map/userLocationVisualTrafficModel";
import { useUserLocationLayer } from "@/hooks/useUserLocationLayer";
import { useCandidateWatchingSpots } from "@/features/airport/watcher/useCandidateWatchingSpots";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { useWakeLock } from "@/hooks/useWakeLock";
import { useNotificationPreferences } from "@/features/notifications/NotificationPreferencesProvider";
import { useNotificationPermission } from "@/features/notifications/useNotificationPermission";
import { useAirportProximityNotifier } from "@/features/notifications/useAirportProximityNotifier";
import { useAircraftProximityNotifier } from "@/features/notifications/useAircraftProximityNotifier";
import { mapSettingsToExplorerLayers } from "@/features/airport/map-settings/mapSettingsModel";
import { filterAirspacesForLevel } from "@/features/airport/map/airspaceChartModel";
import { resolveAirportExplorerMountKey } from "@/features/airport/explorer/airportExplorerUiModel";

import { lazyWithRetry } from "@/features/app-shell/lazyWithRetry";
import { useGlassEntrance } from "@/animations/useGlassEntrance";
import { normalizeHeadingDeg, toFiniteNumber } from "@/utils/math";

const AirportMap = lazyWithRetry(() => import("@/components/map/AirportMap"));
const AircraftPreviewCard = lazyWithRetry(() => import("../../aircraft/preview/AircraftPreviewCard"));

export default function AirportExplorer(props) {
  const mountKey = resolveAirportExplorerMountKey({
    icao: props.icao,
    mode: props.mode,
  });
  return (
    <ExplorerUiProvider key={mountKey}>
      <AirportExplorerContent {...props} />
    </ExplorerUiProvider>
  );
}

function formatUserLocationVisualTrafficStatusLine(
  item: UserLocationVisualTrafficItem,
  t: (key: string, params?: Record<string, unknown>) => string,
) {
  return t("map.visualTrafficLine", {
    callsign: item.callsign || t("map.visualTrafficUnknown"),
    distance: formatVisualTrafficDistanceNm(item.distanceNm),
    direction: formatVisualTrafficDirection(item, t),
  });
}

function formatVisualTrafficDistanceNm(distanceNm: number) {
  if (!Number.isFinite(distanceNm)) return "-";
  if (distanceNm < 1) return "<1";
  return String(Math.round(distanceNm));
}

function formatVisualTrafficDirection(
  item: UserLocationVisualTrafficItem,
  t: (key: string, params?: Record<string, unknown>) => string,
) {
  const clock = item.clockHour || 12;
  const degrees = Math.round(item.relativeDegrees || 0);

  switch (item.relativeSide) {
    case "ahead":
      return t("map.visualTrafficAhead", { clock });
    case "behind":
      return t("map.visualTrafficBehind", { clock });
    case "left":
      return t("map.visualTrafficLeft", { clock, degrees });
    case "right":
      return t("map.visualTrafficRight", { clock, degrees });
    default:
      return t("map.visualTrafficBearing", {
        bearing: String(Math.round(item.bearingDeg)).padStart(3, "0"),
      });
  }
}

function normalizeNearMeLocation(location) {
  const lat = toFiniteNumber(location?.lat);
  const lon = toFiniteNumber(location?.lon);
  if (lat == null || lon == null) return null;
  const speedMps = toFiniteNumber(location?.speedMps);
  return {
    lat,
    lon,
    accuracyMeters: toFiniteNumber(location?.accuracyMeters),
    headingDeg: normalizeHeadingDeg(location?.headingDeg),
    speedMps: speedMps != null && speedMps >= 0 ? speedMps : null,
    altitudeMeters: toFiniteNumber(location?.altitudeMeters),
    updatedAt: Number(location?.updatedAt) || Date.now(),
  };
}

function AirportExplorerContent({
  icao = "",
  airport = null,
  onBack,
  // "airport" (default) = standard airport detail view with full
  // metric cards, candidate watching spots, ATC, etc.
  // "nearMe" = user-location centered view: metric cards collapse to
  // weather + nearby traffic, airport-specific surfaces are skipped,
  // candidate-spots / ATC fetches are skipped, METAR temp comes from
  // the closest nearby airport, sidebar identity reads "Your location".
  mode = "airport",
  nearMeUserLocation = null,
  nearMeSidebarLocation = null,
  nearMeRefresh,
  onNearbyAirportsChange = null,
}) {
  const nearMe = mode === "nearMe";
  const [mapMainContentLoading, setMapMainContentLoading] = useState(true);
  useGlassEntrance(!mapMainContentLoading);
  const [nearMeSidebarHydrated, setNearMeSidebarHydrated] = useState(false);
  const { t } = useI18n();
  const {
    desktopSidebarWidth,
    clientDeviceProfile,
    clientDeviceLayout,
    sidebarOpen,
    isMobile,
    mapZoom,
    mapLabelLevel,
    showRunwayBeams,
    showNavaidMarkers,
    showReportingPoints,
    showCandidateWatchingSpots,
    showCallsigns,
    mapSettings,
    mapSettingsReadyForUserLocation,
    userLocationEnabled,
    airborneFilter,
    typeFilter,
    altitudeLevel,
    selectedAircraftId,
    selectedAirportIcao,
    selectedNavaidKey,
    selectedReportingPointKey,
    selectedAirspaceId,
    selectedAirspaceIds,
    selectedCandidateWatchingSpotId,
    openSidebar,
    closeSidebar,
    selectAircraft,
    setSelectedAircraftId,
    selectAirport,
    selectNavaid,
    setSelectedNavaidKey,
    selectReportingPoint,
    setSelectedReportingPointKey,
    selectAirspace,
    setSelectedAirspaceId,
    setSelectedCandidateWatchingSpotId,
    clearAllPreviewSelections,
    mapFollowsAircraft,
    setUserLocationPreferences,
  } = useExplorerUi();
  const [nearMeUserLocationHidden, setNearMeUserLocationHidden] = useState(false);
  const [wakeLockState, toggleWakeLock] = useWakeLock();
  const [navigationSpotId, setNavigationSpotId] = useState("");
  const [airportMapInstance, setAirportMapInstance] = useState(null);
  const [contextTiles, setContextTiles] = useState({
    airspaces: [],
    navaids: [],
    navaidCounts: [],
    loading: false,
    error: null,
  });
  const airportProfile = useMemo(
    () => resolveAirportProfile({ icao, airport }),
    [icao, airport],
  );
  const airportCoordinatesReady =
    airportProfile.lat != null && airportProfile.lon != null;
  const recenterAirportMap = useCallback(() => {
    if (!airportMapInstance || airportProfile.lat == null || airportProfile.lon == null) {
      return;
    }
    airportMapInstance.setView([airportProfile.lat, airportProfile.lon], mapZoom, {
      animate: true,
    });
  }, [airportMapInstance, airportProfile.lat, airportProfile.lon, mapZoom]);
  const userLocationLayer = useUserLocationLayer({
    enabled: !nearMe,
    focalLat: airportProfile.lat,
    focalLon: airportProfile.lon,
    mapSettingsHydrated: mapSettingsReadyForUserLocation,
    userLocationEnabled,
    setUserLocationPreferences,
    t,
  });
  const nearMeMapUserLocation = useMemo(() => {
    if (!nearMe || nearMeUserLocationHidden) return null;
    return normalizeNearMeLocation(nearMeUserLocation);
  }, [nearMe, nearMeUserLocation, nearMeUserLocationHidden]);
  const nearMeSidebarUserLocation = useMemo(() => {
    if (!nearMe) return null;
    return normalizeNearMeLocation(nearMeSidebarLocation) || nearMeMapUserLocation;
  }, [nearMe, nearMeMapUserLocation, nearMeSidebarLocation]);
  // The here-mode speed/altitude readout follows the user's own motion, so it
  // reads from the live position (not the distance-thresholded sidebar one) and
  // survives hiding the map marker.
  const nearMeSelfLocation = useMemo(
    () => (nearMe ? normalizeNearMeLocation(nearMeUserLocation) : null),
    [nearMe, nearMeUserLocation],
  );
  // Here follows the current GPS fix directly, including after a stationary
  // interval. Aircraft interpolation must not leave the device center stale.
  const nearbyAirportsFocus = nearMeSidebarUserLocation || airportProfile;
  // Nearby-airports list runs first in near-me mode so we can borrow
  // the closest airport's ICAO for the METAR temperature fetch — the
  // current location otherwise has no METAR station of its own.
  const nearbyAirports = useNearbyAirports({
    icao: airportProfile.icao,
    lat: nearbyAirportsFocus.lat,
    lon: nearbyAirportsFocus.lon,
    retainPreviousOnRefresh: nearMe,
  });
  useEffect(() => {
    if (!nearMe || typeof onNearbyAirportsChange !== "function") return;
    onNearbyAirportsChange(nearbyAirports.airports);
  }, [nearMe, nearbyAirports.airports, onNearbyAirportsChange]);
  const metarIcao = nearMe
    ? nearbyAirports.airports?.[0]?.icao || ""
    : airportProfile.icao;
  const { weather, traffic } = useAirportExplorerData(airportProfile, {
    metarIcao,
    selectedAircraftId,
    retainPreviousOnRefresh: nearMe,
  });
  // Proximity alerts: airport alert is here-mode only and fires once per
  // enabled session; aircraft alert runs in every mode (here + airport
  // detail) and re-fires per aircraft on each new approach. Both stay fully
  // inert unless the user both opted in AND already granted the browser
  // Notification permission — no permission-request side effect lives here.
  const { preferences: notificationPreferences } = useNotificationPreferences();
  const { permission: notificationPermission } = useNotificationPermission();
  const notificationsGranted = notificationPermission === "granted";
  useAirportProximityNotifier({
    enabled:
      nearMe &&
      notificationsGranted &&
      notificationPreferences.nearbyAirportEnabled,
    airports: nearbyAirports.airports,
    radiusNm: notificationPreferences.nearbyAirportRadiusNm,
  });
  useAircraftProximityNotifier({
    enabled: notificationsGranted && notificationPreferences.nearbyAircraftEnabled,
    aircraft: traffic.aircraft,
    radiusNm: notificationPreferences.nearbyAircraftRadiusNm,
  });
  const effectiveUserLocation =
    (nearMe ? null : userLocationLayer.userLocation) || nearMeMapUserLocation;
  const userLocationActive = Boolean(effectiveUserLocation);
  const userLocationVisualTraffic = useMemo(
    () =>
      buildUserLocationVisualTraffic({
        userLocation: effectiveUserLocation,
        aircraft: traffic.aircraft,
      }),
    [effectiveUserLocation, traffic.aircraft],
  );
  const userLocationStatusLines = useMemo(
    () =>
      userLocationVisualTraffic.map((item) => ({
        key: getUserLocationVisualTrafficStatusLineKey(item),
        animationKey: getUserLocationVisualTrafficStatusAnimationKey(item),
        line: formatUserLocationVisualTrafficStatusLine(item, t),
      })),
    [t, userLocationVisualTraffic],
  );
  const candidateWatchingSpots = useCandidateWatchingSpots({
    airportIcao: airportProfile.icao,
    enabled: Boolean(airportProfile.icao),
    spots: airport?.spotterLocations || [],
  });
  const navigationSpot = useMemo(
    () =>
      navigationSpotId
        ? candidateWatchingSpots.spots.find(
            (spot) => String(spot?.id || "") === navigationSpotId,
          ) || null
        : null,
    [candidateWatchingSpots.spots, navigationSpotId],
  );
  const airspaceLevel = mapSettingsToExplorerLayers(mapSettings).airspaceLevel;
  const contextualAirspaces = useMemo(() => {
    const seen = new Set();
    const loaded = [...(airport?.airspaces || []), ...contextTiles.airspaces].filter(
      (airspace) => {
        const key = String(airspace?.id || airspace?.name || "");
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      },
    );
    return filterAirspacesForLevel(loaded, airspaceLevel, {
      anchor: { lat: airportProfile.lat, lon: airportProfile.lon },
    });
  }, [
    airport?.airspaces,
    airportProfile.lat,
    airportProfile.lon,
    airspaceLevel,
    contextTiles.airspaces,
  ]);
  const selection = useMemo(
    () =>
      resolveAirportExplorerSelection({
        aircraft: traffic.aircraft,
        selectedAircraftId,
        airports: nearbyAirports.airports,
        selectedAirportIcao,
        navaids: airport?.nearbyNavaids || [],
        selectedNavaidKey,
        reportingPoints: airport?.reportingPoints || [],
        selectedReportingPointKey,
        airspaces: contextualAirspaces,
        selectedAirspaceId,
        selectedAirspaceIds,
        candidateWatchingSpots: candidateWatchingSpots.spots,
        selectedCandidateWatchingSpotId,
      }),
    [
      contextualAirspaces,
      airport?.nearbyNavaids,
      airport?.reportingPoints,
      candidateWatchingSpots.spots,
      nearbyAirports.airports,
      selectedAircraftId,
      selectedAirportIcao,
      selectedNavaidKey,
      selectedReportingPointKey,
      selectedAirspaceId,
      selectedAirspaceIds,
      selectedCandidateWatchingSpotId,
      traffic.aircraft,
    ],
  );

  useEffect(() => {
    if (!selectedAircraftId) return;
    if (!selection.selectedAircraftStillVisible) setSelectedAircraftId("");
  }, [
    selectedAircraftId,
    selection.selectedAircraftStillVisible,
    setSelectedAircraftId,
  ]);

  useEffect(() => {
    if (!selectedNavaidKey) return;
    if (!selection.selectedNavaidStillVisible) setSelectedNavaidKey("");
  }, [
    selectedNavaidKey,
    selection.selectedNavaidStillVisible,
    setSelectedNavaidKey,
  ]);

  useEffect(() => {
    if (!selectedReportingPointKey) return;
    if (!selection.selectedReportingPointStillVisible) {
      setSelectedReportingPointKey("");
    }
  }, [
    selectedReportingPointKey,
    selection.selectedReportingPointStillVisible,
    setSelectedReportingPointKey,
  ]);

  useEffect(() => {
    if (!selectedAirspaceId) return;
    if (!selection.selectedAirspaceStillVisible) setSelectedAirspaceId("");
  }, [
    selectedAirspaceId,
    selection.selectedAirspaceStillVisible,
    setSelectedAirspaceId,
  ]);

  useEffect(() => {
    if (!selectedCandidateWatchingSpotId) return;
    if (!selection.selectedCandidateWatchingSpotStillVisible) {
      setSelectedCandidateWatchingSpotId("");
    }
  }, [
    selectedCandidateWatchingSpotId,
    selection.selectedCandidateWatchingSpotStillVisible,
    setSelectedCandidateWatchingSpotId,
  ]);

  useEffect(() => {
    if (navigationSpotId && !navigationSpot) setNavigationSpotId("");
  }, [navigationSpot, navigationSpotId]);

  const toggleUserLocation = useCallback(() => {
    if (nearMe && nearMeMapUserLocation && !userLocationLayer.userLocation) {
      setNearMeUserLocationHidden(true);
      return;
    }

    if (nearMe && nearMeUserLocationHidden && !userLocationLayer.userLocation) {
      setNearMeUserLocationHidden(false);
      return;
    }

    if (nearMe) return;

    userLocationLayer.toggleUserLocation();
  }, [
    nearMe,
    nearMeMapUserLocation,
    nearMeUserLocationHidden,
    userLocationLayer,
  ]);

  const openSpottingDetail = useCallback((_activeView = "") => {
    // No-op: preset modes have been removed; layers are toggled independently
  }, []);

  const panMapToMobileEntity = useCallback(
    (latValue: unknown, lonValue: unknown) => {
      if (!airportMapInstance) return;
      const lat = Number(latValue);
      const lon = Number(lonValue);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      try {
        const size = airportMapInstance.getSize?.();
        const point = airportMapInstance.latLngToContainerPoint?.([lat, lon]);
        if (
          size &&
          point &&
          point.x >= 32 &&
          point.x <= size.x - 32 &&
          point.y >= 68 &&
          point.y <= Math.max(120, size.y - 240)
        ) {
          return;
        }
        airportMapInstance.panTo([lat, lon], { animate: true });
      } catch {
        // Ignore transient map projection state during rapid route changes
      }
    },
    [airportMapInstance],
  );

  const handleMobileSheetSelectAircraft = useCallback(
    (aircraftId: string) => {
      const transition = resolveMobileSheetSelectionTransition(
        "aircraft",
        aircraftId,
      );
      if (!transition.closeSheet) return;
      setSelectedAircraftId(transition.id);
      closeSidebar();
      const matched = traffic.aircraft.find(
        (item) => getAircraftIdentity(item) === transition.id,
      ) as Record<string, any> | undefined;
      if (matched) panMapToMobileEntity(matched.lat, matched.lon);
    },
    [closeSidebar, panMapToMobileEntity, setSelectedAircraftId, traffic.aircraft],
  );

  const handleMobileSheetSelectAirport = useCallback(
    (nextIcao: string) => {
      const transition = resolveMobileSheetSelectionTransition(
        "airport",
        nextIcao,
      );
      if (!transition.closeSheet) return;
      if (selectedAirportIcao !== transition.id) {
        selectAirport(transition.id);
      }
      closeSidebar();
      const matched = nearbyAirports.airports.find(
        (item) => String(item?.icao || "").toUpperCase() === transition.id,
      );
      if (matched) panMapToMobileEntity(matched.lat, matched.lon);
    },
    [
      closeSidebar,
      nearbyAirports.airports,
      panMapToMobileEntity,
      selectAirport,
      selectedAirportIcao,
    ],
  );

  const handleMobileSheetSelectSpot = useCallback(
    (spotId: string) => {
      const transition = resolveMobileSheetSelectionTransition("spot", spotId);
      if (!transition.closeSheet) return;
      setSelectedCandidateWatchingSpotId(transition.id);
      closeSidebar();
      const matched = candidateWatchingSpots.spots.find(
        (spot) => String(spot?.id || "") === transition.id,
      );
      if (matched) panMapToMobileEntity(matched.lat, matched.lon);
    },
    [
      candidateWatchingSpots.spots,
      closeSidebar,
      panMapToMobileEntity,
      setSelectedCandidateWatchingSpotId,
    ],
  );

  const handleSelectCandidateWatchingSpot = useCallback((spotId) => {
    const nextSpotId = String(spotId || "").trim();
    if (!nextSpotId) return;
    setSelectedCandidateWatchingSpotId(nextSpotId);
  }, [setSelectedCandidateWatchingSpotId]);

  const handleOpenCandidateWatchingSpotNavigation = useCallback(() => {
    const nextSpotId = String(
      selection.selectedCandidateWatchingSpot?.id || "",
    ).trim();
    if (!nextSpotId) return;
    setNavigationSpotId(nextSpotId);
  }, [selection.selectedCandidateWatchingSpot]);

  const handleClearPreviewSelections = useCallback(() => {
    setNavigationSpotId("");
    clearAllPreviewSelections();
  }, [clearAllPreviewSelections]);

  const metarLookupExpected = !nearMe || Boolean(metarIcao);
  const criticalLoadingSettled = areCriticalLoadingRequestsSettled({
    aircraftPositionsSettled: traffic.aircraftPositionsSettled,
    metarSettled: metarLookupExpected
      ? weather.metarSettled
      : nearbyAirports.settled,
    nearbyAirportsSettled: nearbyAirports.settled,
  });
  const loadingOverlayActive =
    !criticalLoadingSettled || traffic.aircraftLoadingOverlayActive;
  useEffect(() => {
    if (!nearMe) {
      setNearMeSidebarHydrated(false);
      return;
    }
    if (criticalLoadingSettled) setNearMeSidebarHydrated(true);
  }, [criticalLoadingSettled, nearMe]);
  const loadingOverlaySources = {
    trafficLoading:
      traffic.aircraftLoadingOverlayActive || !traffic.aircraftPositionsSettled,
    weatherLoading: weather.metarLoading || !weather.metarSettled,
    nearbyAirportsLoading: nearbyAirports.loading || !nearbyAirports.settled,
    routeLoadingCount: traffic.routeLoadingCount,
  };
  const sourceLoadingState = resolveAircraftLoadingOverlayState({
    mapReady: true,
    variant: "airport",
    feedLoading: false,
    ...loadingOverlaySources,
  });
  const sourceLoadingCopy = useMapLoadingOverlayText({
    mode: sourceLoadingState.mode,
    reason: sourceLoadingState.reason,
    variant: "airport",
  });
  const sourceLoadingStatus = sourceLoadingState.active
    ? sourceLoadingCopy.status
    : "";
  const previewSelectionActive = Boolean(
    selection.selectedAircraft ||
      selection.selectedAirport ||
      selection.selectedNavaid ||
      selection.selectedReportingPoint ||
      selection.selectedAirspace ||
      selection.selectedAirspaces?.length ||
      selection.selectedCandidateWatchingSpot,
  );
  const toolbarContextProps = {
    wakeLockState,
    onToggleWakeLock: toggleWakeLock,
    userLocationActive: nearMe
      ? userLocationActive
      : userLocationLayer.userLocationActive,
    userLocationPending: nearMe ? false : userLocationLayer.userLocationPending,
    userLocationNotice: nearMe ? "" : userLocationLayer.userLocationNotice,
    userLocationPermissionDenied: nearMe
      ? false
      : userLocationLayer.userLocationPermissionDenied,
    userLocationPositionReady: nearMe ? false : userLocationLayer.userLocationPositionReady,
    userLocationCompassHeadingDeg: nearMe ? null : userLocationLayer.userLocationCompassHeadingDeg,
    onRequestUserLocationPermission: nearMe
      ? null
      : () => userLocationLayer.requestUserLocation({ requestCompassPermission: true }),
    onToggleUserLocation: toggleUserLocation,
  };
  const sidebarFocusLat = nearMe
    ? nearMeSidebarUserLocation?.lat ?? airportProfile.lat
    : airportProfile.lat;
  const sidebarFocusLon = nearMe
    ? nearMeSidebarUserLocation?.lon ?? airportProfile.lon
    : airportProfile.lon;
  const mapShellStyle = {
    ...(clientDeviceLayout.safeAreaCssVariables as CSSProperties | undefined),
  } as CSSProperties;
  const sidebarProps = {
    icao: airportProfile.icao,
    iata: airportProfile.iata,
    name: airportProfile.name,
    localizedName: airportProfile.localizedName,
    city: airportProfile.city,
    country: airportProfile.country,
    lat: airportProfile.lat,
    lon: airportProfile.lon,
    placeLat: nearMe ? sidebarFocusLat : undefined,
    placeLon: nearMe ? sidebarFocusLon : undefined,
    elevationFt: airportProfile.elevationFt,
    metar: weather.metar,
    metarRaw: weather.metarRaw,
    metarLoading: weather.metarLoading,
    aircraft: traffic.aircraft,
    aircraftLoading: loadingOverlaySources.trafficLoading,
    airports: nearbyAirports.airports,
    // In near-me mode there's no airport identity, so airport-specific
    // frequencies stay empty and the metric grid only shows weather + nearby.
    frequencies: nearMe ? [] : airport?.frequencies || [],
    candidateWatchingSpots: candidateWatchingSpots.spots,
    focusLat: sidebarFocusLat,
    focusLon: sidebarFocusLon,
    selectedAircraftId,
    selectedAirportIcao,
    selectedCandidateWatchingSpotId,
    lastUpdated: traffic.lastUpdated,
    feedStatus: traffic.feedStatus,
    feedSource: traffic.feedSource,
    loadingStatus: sourceLoadingStatus,
    nearMe,
    nearMeSelfSpeedMps: nearMe ? nearMeSelfLocation?.speedMps ?? null : null,
    nearMeSelfAltitudeMeters: nearMe
      ? nearMeSelfLocation?.altitudeMeters ?? null
      : null,
    nearMeSelfHeadingDeg: nearMe ? nearMeSelfLocation?.headingDeg ?? null : null,
    nearMeRefresh,
    onSelectAircraft: selectAircraft,
    onSelectAirport: selectAirport,
    onSelectCandidateWatchingSpot: handleSelectCandidateWatchingSpot,
    onOpenSpotting: openSpottingDetail,
    onBack,
    onMap: closeSidebar,
    fillAircraftList: true,
    loading: shouldShowNearMeSidebarLoading({
      nearMe,
      hasHydratedSidebar: nearMeSidebarHydrated,
      shellLoading: loadingOverlayActive || mapMainContentLoading,
    }),
  };
  const mobileSheetSidebarProps = {
    ...sidebarProps,
    onSelectAircraft: handleMobileSheetSelectAircraft,
    onSelectAirport: handleMobileSheetSelectAirport,
    onSelectCandidateWatchingSpot: handleMobileSheetSelectSpot,
  };
  const mobileSheetLabel = t("sidebar.mobileSheetAria", {
    name: nearMe
      ? t("sidebar.nearMeTitle")
      : airportProfile.iata || airportProfile.icao || airportProfile.name || t("sidebar.airport"),
  });

  return (
    <SelectedAircraftTraceProvider
      selectedAircraft={selection.selectedAircraft}
      showSelectedTrace={false}
    >
      {previewSelectionActive && (
        <Suspense fallback={null}>
          <AircraftPreviewCard
            aircraft={selection.selectedAircraft}
            nearbyAircraft={traffic.aircraft}
            airport={selection.selectedAirport}
            navaid={selection.selectedNavaid}
            reportingPoint={selection.selectedReportingPoint}
            airspace={selection.selectedAirspace}
            airspaces={selection.selectedAirspaces}
            selectedAirspaceId={selectedAirspaceId}
            onSelectAirspace={setSelectedAirspaceId}
            candidateWatchingSpot={selection.selectedCandidateWatchingSpot}
            candidateWatchingSpotAttribution={candidateWatchingSpots.sourceAttribution}
            onOpenCandidateWatchingSpotNavigation={
              selection.selectedCandidateWatchingSpot
                ? handleOpenCandidateWatchingSpotNavigation
                : undefined
            }
            isMobile={isMobile}
            sidebarOpen={sidebarOpen}
            onDismiss={handleClearPreviewSelections}
            clientDeviceProfile={clientDeviceProfile}
            preferMobilePreview={
              clientDeviceLayout.useDesktopMobileLandscapeLayout
            }
            safeAreaInsets={clientDeviceLayout.safeAreaInsets}
          />
        </Suspense>
      )}
      <div
        data-client-orientation={clientDeviceLayout.orientation}
        data-client-mobile-device={
          clientDeviceLayout.isMobileDevice ? "true" : "false"
        }
        data-client-horizontal-obstruction={
          clientDeviceLayout.hasHorizontalViewportObstruction ? "true" : "false"
        }
        style={mapShellStyle}
        className={`font-sans text-atc-text ${
          isMobile
            ? "airport-map-kit app-detail-shell fixed inset-0 z-0 flex overflow-hidden overscroll-y-none"
            : `airport-map-kit ${
                sidebarOpen ? "airport-map-kit--sidebar-open" : ""
              } flex h-dvh overflow-hidden`
        }`}
      >
        {!isMobile && (
          <AirportExplorerDesktopSidebar
            open={sidebarOpen}
            width={desktopSidebarWidth}
            compactLandscape={clientDeviceLayout.useDesktopMobileLandscapeLayout}
            sidebarProps={sidebarProps}
          />
        )}

        <div
          className="airport-map-stage relative min-w-0 flex-1 overflow-hidden bg-atc-bg"
        >
          <ExplorerMapMenu
            feedSource={traffic.feedSource}
            feedStatus={traffic.feedStatus}
            lastUpdated={traffic.lastUpdated}
            loadingStatus={sourceLoadingStatus}
            realtimeStatus={traffic.realtimeStatus}
            userLocationStatusLines={userLocationStatusLines}
            onRecenter={recenterAirportMap}
            hideMobileStatus={previewSelectionActive}
            {...toolbarContextProps}
          />

          {!sidebarOpen &&
          !mapMainContentLoading ? (
            <MobilePrimaryContextPill
              mode={nearMe ? "nearMe" : "airport"}
              open={sidebarOpen}
              onOpen={openSidebar}
              icao={airportProfile.icao}
              iata={airportProfile.iata}
              name={airportProfile.name}
              localizedName={airportProfile.localizedName}
              city={airportProfile.city}
              country={airportProfile.country}
              elevationFt={airportProfile.elevationFt}
              lat={airportProfile.lat}
              lon={airportProfile.lon}
              placeLat={nearMe ? sidebarFocusLat : undefined}
              placeLon={nearMe ? sidebarFocusLon : undefined}
              aircraftCount={traffic.aircraft.length}
              metar={weather.metar}
              metarRaw={weather.metarRaw}
              frequenciesCount={nearMe ? 0 : (airport?.frequencies || []).length}
              spotsCount={candidateWatchingSpots.spots.length}
              feedStatus={traffic.feedStatus}
              selfSpeedMps={nearMeSelfLocation?.speedMps ?? null}
              selfHeadingDeg={nearMeSelfLocation?.headingDeg ?? null}
            />
          ) : null}

          {mapSettingsReadyForUserLocation && airportCoordinatesReady ? (
            <Suspense fallback={<MapLoadingFallback />}>
              <AirportMap
              icao={airportProfile.icao}
              lat={airportProfile.lat}
              lon={airportProfile.lon}
              airportElevationFt={airportProfile.elevationFt}
              zoom={mapZoom}
              aircraft={traffic.aircraft}
              nearbyAirports={nearbyAirports.airports}
              nearbyNavaids={airport?.nearbyNavaids || []}
              reportingPoints={airport?.reportingPoints || []}
              airspaces={airport?.airspaces || []}
              airport={airport}
              // Airspace is viewport context, not airport-detail data. Keep
              // this active for both airport and Here modes so the same
              // visible polygons follow the map whenever the layer is on.
              contextTileOverlays
              onContextTilesChange={setContextTiles}
              mapLabelLevel={mapLabelLevel}
              showRunwayBeams={showRunwayBeams}
              showNavaidMarkers={showNavaidMarkers}
              showReportingPoints={showReportingPoints}
              showAirspaces={mapSettingsToExplorerLayers(mapSettings).showAirspaces}
              airspaceLevel={airspaceLevel}
              showCandidateWatchingSpots={showCandidateWatchingSpots}
              showCallsigns={showCallsigns}
              showAtmosphericHaze={
                mapSettingsToExplorerLayers(mapSettings).showAtmosphericHaze
              }
              hazeWeather={weather.metar}
              hazeWeatherRaw={weather.metarRaw}
              baseLayer={mapSettings?.baseLayer}
              airborneFilter={airborneFilter}
              typeFilter={typeFilter}
              altitudeLevel={altitudeLevel}
              selectedAircraftId={selectedAircraftId}
              selectedAirportIcao={selectedAirportIcao}
              selectedNavaidKey={selectedNavaidKey}
              selectedReportingPointKey={selectedReportingPointKey}
              selectedAirspaceId={selectedAirspaceId}
              selectedCandidateWatchingSpotId={selectedCandidateWatchingSpotId}
              candidateWatchingSpots={candidateWatchingSpots.spots}
              followsCenter={nearMe || mapFollowsAircraft}
              floatingSidebarAware={!isMobile && sidebarOpen}
              onSelectAircraft={selectAircraft}
              onSelectAirport={selectAirport}
              onSelectNavaid={selectNavaid}
              onSelectReportingPoint={selectReportingPoint}
              onSelectAirspace={selectAirspace}
              onSelectCandidateWatchingSpot={handleSelectCandidateWatchingSpot}
              runwayMap={airport?.runwayMap}
              surfaceMap={airport?.surfaceMap}
              loadingOverlayActive={loadingOverlayActive}
              loadingOverlaySources={loadingOverlaySources}
              userLocation={effectiveUserLocation}
              onMapInstanceChange={setAirportMapInstance}
              onMainContentLoadingChange={setMapMainContentLoading}
              mapInteractionMode={nearMe
                ? AirportMapInteractionMode.UserLocationTracking
                : AirportMapInteractionMode.AirportExploration}
              />
            </Suspense>
          ) : (
            <MapLoadingFallback />
          )}

          {isMobile ? (
            <MobileSecondarySheet
              open={sidebarOpen}
              onOpenChange={(nextOpen) => {
                if (nextOpen) openSidebar();
                else closeSidebar();
              }}
              ariaLabel={mobileSheetLabel}
            >
              <AirportSidebar
                {...mobileSheetSidebarProps}
                surface="sheet"
                onClose={closeSidebar}
              />
            </MobileSecondarySheet>
          ) : null}
          <CandidateWatchingSpotNavigationModal
            spot={navigationSpot}
            open={Boolean(navigationSpot)}
            mobile={isMobile}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) setNavigationSpotId("");
            }}
          />
        </div>
      </div>
    </SelectedAircraftTraceProvider>
  );
}
