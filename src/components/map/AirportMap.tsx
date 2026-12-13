import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { toast } from "sonner";
import { MapContext } from "./MapContext";
import MapTileLayers from "./MapTileLayers";
import AirportMarker from "./AirportMarker";
import MapRangeLegend from "./MapRangeLegend";
import AirspaceLayer from "./AirspaceLayer";
import { filterAirspacesForLevel } from "@/models/airport/airspaceChartModel";
import { DEFAULT_AIRSPACE_LEVEL } from "@/models/airport/airspaceLevelModel";
import NearbyAirportLayer from "./NearbyAirportLayer";
import NavaidLabelLayer from "./NavaidLabelLayer";
import NavaidCountLayer from "./NavaidCountLayer";
import ReportingPointLabelLayer from "./ReportingPointLabelLayer";
import MapBadgeCollisionLayer from "./MapBadgeCollisionLayer";
import {
  classifyWheelZoom,
  trackpadPinchZoomDelta,
  trackpadScrollZoomDelta,
  wheelDeltaYPx,
  wheelNotchZoomDelta,
  type WheelZoomKind,
} from "@/models/airport/wheelZoomModel";
import AircraftCanvasLayer from "./AircraftCanvasLayer";
import UserLocationMarker from "./UserLocationMarker";
import RunwayAnnotationLayer from "./RunwayAnnotationLayer";
import AirportSurfaceLayer from "./AirportSurfaceLayer";
import AirportGroundLightingLayer from "./AirportGroundLightingLayer";
import {
  buildRunwayMapFromSurfaceMap,
  resolveRunwayAnnotationVisibility,
} from "@/models/airport/runwayAnnotationModel";
import {
  ActiveRunwayTracker,
  type ActiveRunwayAnalysis,
} from "@/models/airport/activeRunwayModel";
import { AIRPORT_MAP_FALLBACK_CENTER } from "../../config/airportMap";
import {
  AIRPORT_MAP_ZOOM,
  AIRPORT_MAP_ZOOM_MAX,
} from "../../config/aviation";
import MapAttribution from "./MapAttribution";
import GlassBendPauseLayer from "./GlassBendPauseLayer";
import MapLoadingOverlay, {
  useMapLoadingOverlayText,
  useResolvedMapLoadingOverlay,
} from "./MapLoadingOverlay";
import { getAircraftIdentity } from "@/models/airport/airportContextUiModel";
import { useI18n } from "@/hooks/useI18n";
import {
  DEFAULT_ALTITUDE_LEVELS,
  aircraftMatchesFilters,
} from "@/models/aircraft/aircraftFilters";
import {
  getMapOverlayTheme,
  resolveAirportMapInitialCenter,
  getVisibleAircraft,
  resolveNearbyAirportLayerDisplay,
  resolveAirportMapFocalCenter,
  resolveDocumentTheme,
} from "@/models/airport/airportMapModel";
import {
  MAP_DEFERRED_FOCAL_CENTER_CUTOFF_MS,
  MAP_VISUAL_CONTENT_POLL_MS,
  MAP_VISUAL_CONTENT_READY_CUTOFF_MS,
  hasActiveMapLoadingSource,
  resolveMapVisualGateKey,
  resolveMapVisualReady,
  resolveMapVisualRequirements,
} from "@/models/airport/mapVisualReadinessModel";
import {
  resolveMapLoadingPresentation,
  resolveMapSurfaceVisibility,
} from "@/models/aircraft/aircraftLoadingOverlayModel";
import { useAviationContextTiles } from "@/hooks/useAviationContextTiles";
import { shouldUseNavaidCountTiles } from "@/models/airport/aviationContextDisplayModel";
import {
  getFloatingSidebarOcclusionWidth,
  getOffsetMapCenter,
} from "./mapViewportOffset";
import {
  clampMapCenterToNearbySquare,
  NEARBY_EXPLORER_DRAG_HALF_SIDE_NM,
  NEARBY_EXPLORER_RADIUS_NM,
} from "@/models/airport/nearbyExplorerRadiusModel";
import {
  AirportMapInteractionMode,
  resolveAirportMapInteraction,
} from "@/models/airport/mapInteractionMode";
import {
  notifyMapContinuousInteraction,
  subscribeMapInteractionGate,
} from "@/mechanisms/map/mapInteractionGate";
import { subscribeAircraftMotionFrame } from "./aircraftMotionFrameLoop";
import { useSunLight } from "@/hooks/useSunLight";
import { resolveSunLightTint } from "@/models/airport/sunLightModel";
import {
  resolveWeatherHazeDensity,
  type HazeWeather,
} from "@/models/airport/atmosphericHazeModel";
import {
  resolveVolumetricAtmosphereState,
  type VolumetricAtmosphereWeather,
} from "@/models/airport/volumetricAtmosphereModel";
import { shouldAnimateAircraftVisualPosition } from "@/utils/aircraftMotion";
import {
  beginUserLocationGlide,
  userLocationGlidePosition,
  type UserLocationGlide,
} from "@/hooks/userLocationGlideModel";

const resolveCurrentTheme = () =>
  typeof document !== "undefined"
    ? resolveDocumentTheme(document.documentElement)
    : "dark";

const WEB_MERCATOR_MAX_LAT = 85.05112878;
const WEB_MERCATOR_BOUNDS = [
  [-WEB_MERCATOR_MAX_LAT, -180],
  [WEB_MERCATOR_MAX_LAT, 180],
] as any;

export default function AirportMap({
  icao = "",
  lat = null,
  lon = null,
  airportElevationFt = null,
  zoom = 13,
  aircraft = [],
  nearbyAirports = [],
  nearbyNavaids = [],
  reportingPoints = [],
  airspaces = [],
  contextTileOverlays = false,
  contextTileRefreshKey = "",
  fullTraceContext = false,
  onContextTilesChange = null,
  airport = null,
  mapLabelLevel = "off",
  showRunwayBeams = true,
  showNavaidMarkers = false,
  showReportingPoints = false,
  showAirspaces = true,
  airspaceLevel = DEFAULT_AIRSPACE_LEVEL,
  showCallsigns = true,
  showAtmosphericHaze = true,
  hazeWeather = null,
  hazeWeatherRaw = "",
  baseLayer = "terrain",
  airborneFilter = "all",
  typeFilter = "all",
  altitudeLevel = DEFAULT_ALTITUDE_LEVELS,
  selectedAircraftId = "",
  selectedAirportIcao = "",
  selectedNavaidKey = "",
  selectedReportingPointKey = "",
  selectedAirspaceId = "",
  focalAircraftId = "",
  focalVisualPosition = null,
  focalVisualPositionRef = null,
  focalMotionRef = null,
  focalMotionKey = "",
  followsCenter = true,
  floatingSidebarAware = false,
  onSelectAircraft,
  onSelectAirport,
  onSelectNavaid,
  onSelectReportingPoint,
  onSelectAirspace,
  runwayMap = null,
  surfaceMap = null,
  externalActiveRunways = undefined,
  focalRangeRings = null,
  fallbackCenter = AIRPORT_MAP_FALLBACK_CENTER,
  deferUntilFocal = false,
  loadingOverlayActive = false,
  loadingOverlayVariant = "airport",
  loadingOverlayCallsign = "",
  loadingOverlaySources = {},
  flightTerminalReason = "",
  userLocation = null,
  onMapInstanceChange = null,
  onMainContentLoadingChange = null,
  mapInteractionMode = AirportMapInteractionMode.AirportExploration,
  children = null,
}: Record<string, any>) {
  const { locale, t } = useI18n();
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const sizeObs = useRef(null);
  // Set by AircraftCanvasLayer; the map click handler hit-tests aircraft through
  // it (the canvas pane is pointer-events:none, so clicks reach the map).
  const aircraftHitTestRef = useRef<((cp: any) => string | null) | null>(null);
  const airspaceHitTestRef = useRef<((event: any) => string[]) | null>(null);
  const mapDragRef = useRef(false);
  const floatingSidebarAwareRef = useRef(floatingSidebarAware);
  floatingSidebarAwareRef.current = floatingSidebarAware;
  const [mapInstance, setMapInstance] = useState(null);
  const [mapTilesReady, setMapTilesReady] = useState(false);
  const [visualContentReady, setVisualContentReady] = useState(false);
  const [initialVisualReady, setInitialVisualReady] = useState(false);
  const [deferredFocalCutoffReached, setDeferredFocalCutoffReached] =
    useState(false);
  const [leafletZoom, setLeafletZoom] = useState(zoom);
  const [loadingOverlayPlayback, setLoadingOverlayPlayback] = useState({
    visible: true,
    exiting: false,
  });
  const [currentTheme, setCurrentTheme] = useState(() => resolveCurrentTheme());
  const compactRunwayAnnotations = Number(leafletZoom) <= AIRPORT_MAP_ZOOM.approach;
  const mapInteraction = useMemo(
    () => resolveAirportMapInteraction(mapInteractionMode),
    [mapInteractionMode],
  );
  const focalCenter = useMemo(
    () => resolveAirportMapFocalCenter({ lat, lon }),
    [lat, lon],
  );
  const glidesFocal =
    mapInteractionMode === AirportMapInteractionMode.UserLocationTracking &&
    !focalVisualPositionRef;
  const focalGlideRef = useRef<UserLocationGlide | null>(null);
  const focalGlideKey =
    glidesFocal && focalCenter ? `${focalCenter.lat}:${focalCenter.lon}` : "";
  useLayoutEffect(() => {
    if (!focalGlideKey || !focalCenter) {
      focalGlideRef.current = null;
      return;
    }
    focalGlideRef.current = beginUserLocationGlide(
      focalGlideRef.current,
      focalCenter,
      Date.now(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focalGlideKey]);
  const followOcclusionWidthRef = useRef(0);
  useEffect(() => {
    if (!deferUntilFocal || focalCenter) {
      setDeferredFocalCutoffReached(false);
      return undefined;
    }

    setDeferredFocalCutoffReached(false);
    const timer = window.setTimeout(() => {
      setDeferredFocalCutoffReached(true);
    }, MAP_DEFERRED_FOCAL_CENTER_CUTOFF_MS);
    return () => window.clearTimeout(timer);
  }, [deferUntilFocal, focalCenter]);
  const shouldDeferInitialCenter =
    Boolean(deferUntilFocal && !deferredFocalCutoffReached);
  const initialCenter = useMemo(
    () =>
      resolveAirportMapInitialCenter({
        focalCenter,
        fallbackCenter,
        deferUntilFocal: shouldDeferInitialCenter,
      }),
    [fallbackCenter, focalCenter, shouldDeferInitialCenter],
  );
  const canInitializeMap = Boolean(initialCenter);
  const visualGateKey = resolveMapVisualGateKey({
    variant: loadingOverlayVariant,
    icao,
    callsign: loadingOverlayCallsign,
  });

  useEffect(() => {
    setCurrentTheme(resolveCurrentTheme());
    const observer = new MutationObserver(() => {
      const next = resolveCurrentTheme();
      setCurrentTheme((current) => (current === next ? current : next));
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setInitialVisualReady(false);
    setVisualContentReady(false);
    setMapTilesReady(false);
  }, [visualGateKey]);

  useEffect(() => {
    if (!mapEl.current || mapRef.current || !initialCenter) return undefined;
    const gestureZoomMode = mapInteraction.allowsDragging ? true : "center";
    const map = L.map(mapEl.current, {
      center: [initialCenter.lat, initialCenter.lon],
      zoom,
      minZoom: mapInteraction.minZoom,
      maxZoom: Math.max(AIRPORT_MAP_ZOOM_MAX, 16),
      // Continuous fractional zoom so two-finger pinch/spread scales 1:1 with
      // finger distance instead of stepping in discrete increments.
      zoomSnap: 0,
      zoomDelta: 0.75,
      zoomControl: false,
      attributionControl: false,
      // Native gesture-driven zoom & pan: two-finger pinch/spread, drag,
      // trackpad pinch, scroll wheel, and double-tap/double-click.
      scrollWheelZoom: gestureZoomMode,
      dragging: mapInteraction.allowsDragging,
      touchZoom: gestureZoomMode,
      doubleClickZoom: gestureZoomMode,
      bounceAtZoomLimits: true,
      inertia: true,
      boxZoom: false,
      keyboard: false,
      tap: false,
      maxBounds: WEB_MERCATOR_BOUNDS,
      maxBoundsViscosity: 1,
    } as any);
    mapRef.current = map;
    setMapInstance(map);

    // All wheel zoom runs here instead of Leaflet's ScrollWheelZoom, which
    // crushes small deltas through a sigmoid and drops events while a step
    // animates, so a trackpad gesture moved only a tiny bit. Trackpad pinch
    // (`wheel` with `ctrlKey: true`; Safari also fires `gesturestart` /
    // `gesturechange`) and two-finger scroll zoom continuously; each
    // mouse-wheel notch animates one zoom level.
    const container = map.getContainer();
    let lastCtrlWheelAt = 0;
    let lastTouchPinchAt = 0;
    let lastWheelAt = Number.NEGATIVE_INFINITY;
    let lastWheelKind: WheelZoomKind | null = null;
    let safariGestureStartZoom: number | null = null;
    let safariGestureAnchor: L.Point | null = null;
    let pendingSafariTargetZoom: number | null = null;
    let safariGestureRafId = 0;
    let pendingZoomDelta = 0;
    let pendingWheelAnchor: L.Point | null = null;
    let wheelRafId = 0;
    let notchTargetZoom: number | null = null;
    let notchAnchor: L.Point | null = null;

    const clampZoom = (nextZoom: number) =>
      Math.min(map.getMaxZoom(), Math.max(map.getMinZoom(), nextZoom));

    const applyContinuousZoom = (
      nextZoomRaw: number,
      anchorPoint: L.Point | null,
      animate = false,
    ) => {
      const nextZoom = clampZoom(nextZoomRaw);
      if (!Number.isFinite(nextZoom)) return;
      if (Math.abs(nextZoom - map.getZoom()) < 0.0005) return;
      notifyMapContinuousInteraction(map);
      if (map.options.scrollWheelZoom === "center" || !anchorPoint) {
        map.setZoom(nextZoom, { animate });
      } else {
        map.setZoomAround(anchorPoint, nextZoom, { animate });
      }
    };

    const stepTowardNotchTarget = () => {
      if (notchTargetZoom == null || (map as any)._animatingZoom) return;
      if (Math.abs(notchTargetZoom - map.getZoom()) < 0.0005) {
        notchTargetZoom = null;
        return;
      }
      applyContinuousZoom(notchTargetZoom, notchAnchor, true);
    };
    map.on("zoomend", stepTowardNotchTarget);

    const flushWheelZoom = () => {
      wheelRafId = 0;
      const zoomDelta = pendingZoomDelta;
      pendingZoomDelta = 0;
      if (!Number.isFinite(zoomDelta) || zoomDelta === 0) return;
      applyContinuousZoom(map.getZoom() + zoomDelta, pendingWheelAnchor);
    };

    const handleWheel = (event: WheelEvent) => {
      if (!map.options.scrollWheelZoom) return;
      event.preventDefault();
      event.stopPropagation();
      const now = performance.now();
      const deltaY = wheelDeltaYPx(event);
      let zoomDelta: number;
      if (event.ctrlKey) {
        lastCtrlWheelAt = now;
        zoomDelta = trackpadPinchZoomDelta(deltaY);
      } else {
        lastWheelKind = classifyWheelZoom(event, now - lastWheelAt, lastWheelKind);
        lastWheelAt = now;
        if (lastWheelKind === "notch") {
          const step = wheelNotchZoomDelta(deltaY);
          if (!step) return;
          notchAnchor = map.mouseEventToContainerPoint(event);
          notchTargetZoom = clampZoom((notchTargetZoom ?? map.getZoom()) + step);
          stepTowardNotchTarget();
          return;
        }
        zoomDelta = trackpadScrollZoomDelta(deltaY);
      }
      notchTargetZoom = null;
      if (!Number.isFinite(zoomDelta) || zoomDelta === 0) return;

      pendingZoomDelta += zoomDelta;
      pendingWheelAnchor = map.mouseEventToContainerPoint(event);
      if (!wheelRafId) {
        wheelRafId = window.requestAnimationFrame(flushWheelZoom);
      }
    };

    const markTouchPinch = (event: TouchEvent) => {
      if (event.touches.length >= 2 || (map.touchZoom as any)?._zooming) {
        lastTouchPinchAt = performance.now();
        safariGestureStartZoom = null;
        safariGestureAnchor = null;
      }
    };

    const handleSafariGestureStart = (event: Event) => {
      event.preventDefault();
      if (
        (map.touchZoom as any)?._zooming ||
        (map as any)._animatingZoom ||
        performance.now() - lastTouchPinchAt < 300
      ) {
        safariGestureStartZoom = null;
        safariGestureAnchor = null;
        return;
      }
      const gestureEvent = event as unknown as {
        clientX?: number;
        clientY?: number;
      };
      safariGestureStartZoom = map.getZoom();
      if (
        typeof gestureEvent.clientX === "number" &&
        typeof gestureEvent.clientY === "number"
      ) {
        safariGestureAnchor = map.mouseEventToContainerPoint(
          gestureEvent as unknown as MouseEvent,
        );
      } else {
        safariGestureAnchor = null;
      }
    };

    const flushSafariGestureZoom = () => {
      safariGestureRafId = 0;
      if (pendingSafariTargetZoom == null) return;
      const targetZoom = pendingSafariTargetZoom;
      pendingSafariTargetZoom = null;
      applyContinuousZoom(targetZoom, safariGestureAnchor);
    };

    const handleSafariGestureChange = (event: Event) => {
      event.preventDefault();
      // Skip if touch pinch (Leaflet TouchZoom), zoom animation, or ctrlKey wheel handled this gesture.
      if (
        (map.touchZoom as any)?._zooming ||
        (map as any)._animatingZoom ||
        performance.now() - lastTouchPinchAt < 300 ||
        performance.now() - lastCtrlWheelAt < 80
      ) {
        safariGestureStartZoom = null;
        safariGestureAnchor = null;
        pendingSafariTargetZoom = null;
        return;
      }
      const scale = Number((event as unknown as { scale?: number }).scale);
      if (
        safariGestureStartZoom == null ||
        !Number.isFinite(scale) ||
        scale <= 0
      ) {
        return;
      }
      pendingSafariTargetZoom = safariGestureStartZoom + Math.log2(scale);
      if (!safariGestureRafId) {
        safariGestureRafId = window.requestAnimationFrame(flushSafariGestureZoom);
      }
    };

    const handleSafariGestureEnd = (event: Event) => {
      event.preventDefault();
      safariGestureStartZoom = null;
      safariGestureAnchor = null;
      pendingSafariTargetZoom = null;
    };

    container.addEventListener("touchstart", markTouchPinch, { passive: true });
    container.addEventListener("touchmove", markTouchPinch, { passive: true });
    container.addEventListener("touchend", markTouchPinch, { passive: true });
    container.addEventListener("wheel", handleWheel, {
      passive: false,
      capture: true,
    });
    container.addEventListener("gesturestart", handleSafariGestureStart, {
      passive: false,
    });
    container.addEventListener("gesturechange", handleSafariGestureChange, {
      passive: false,
    });
    container.addEventListener("gestureend", handleSafariGestureEnd, {
      passive: false,
    });

    sizeObs.current = new ResizeObserver(() => {
      requestAnimationFrame(() => mapRef.current?.invalidateSize());
    });
    sizeObs.current.observe(mapEl.current);

    return () => {
      if (wheelRafId) window.cancelAnimationFrame(wheelRafId);
      if (safariGestureRafId) window.cancelAnimationFrame(safariGestureRafId);
      map.off("zoomend", stepTowardNotchTarget);
      container.removeEventListener("touchstart", markTouchPinch);
      container.removeEventListener("touchmove", markTouchPinch);
      container.removeEventListener("touchend", markTouchPinch);
      container.removeEventListener("wheel", handleWheel, {
        capture: true,
      });
      container.removeEventListener("gesturestart", handleSafariGestureStart);
      container.removeEventListener("gesturechange", handleSafariGestureChange);
      container.removeEventListener("gestureend", handleSafariGestureEnd);
      sizeObs.current?.disconnect();
      sizeObs.current = null;
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canInitializeMap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const gestureZoomMode = mapInteraction.allowsDragging ? true : "center";
    map.options.scrollWheelZoom = gestureZoomMode;
    map.options.touchZoom = gestureZoomMode;
    map.options.doubleClickZoom = gestureZoomMode;
    map.setMinZoom(mapInteraction.minZoom);
    if (mapInteraction.allowsDragging) {
      map.dragging.enable();
    } else {
      map.dragging.disable();
      mapDragRef.current = false;
    }
  }, [mapInstance, mapInteraction.allowsDragging, mapInteraction.minZoom]);

  useEffect(() => {
    if (typeof onMapInstanceChange !== "function") return;
    onMapInstanceChange(mapInstance);
    return () => onMapInstanceChange(null);
  }, [mapInstance, onMapInstanceChange]);

  useEffect(() => {
    if (
      !mapInstance ||
      !focalCenter ||
      !mapInteraction.showsNearbyTrafficBoundary
    ) {
      return undefined;
    }

    const boundary = L.circle([focalCenter.lat, focalCenter.lon], {
      className: "airport-map__nearby-boundary",
      radius: NEARBY_EXPLORER_RADIUS_NM * 1852,
      interactive: false,
    }).addTo(mapInstance);

    return () => {
      boundary.remove();
    };
  }, [focalCenter, mapInstance, mapInteraction.showsNearbyTrafficBoundary]);

  useEffect(() => {
    if (
      !mapInstance ||
      !focalCenter ||
      !mapInteraction.constrainsViewportToNearbyTraffic
    ) {
      return undefined;
    }

    const markDrag = () => {
      mapDragRef.current = true;
    };
    const constrainDrag = () => {
      if (!mapDragRef.current) return;
      mapDragRef.current = false;
      const center = mapInstance.getCenter?.();
      const next = clampMapCenterToNearbySquare({
        anchor: focalCenter,
        center,
      });
      if (!next?.corrected) return;
      mapInstance.setView([next.lat, next.lng], mapInstance.getZoom(), {
        animate: false,
      });
      toast.info(t("map.nearbyBoundaryTitle"), {
        id: "airport-nearby-boundary",
        description: t("map.nearbyBoundaryDescription", {
          radius: NEARBY_EXPLORER_DRAG_HALF_SIDE_NM,
        }),
      });
    };

    mapInstance.on("dragstart", markDrag);
    mapInstance.on("moveend", constrainDrag);
    return () => {
      mapInstance.off("dragstart", markDrag);
      mapInstance.off("moveend", constrainDrag);
    };
  }, [
    focalCenter,
    mapInstance,
    mapInteraction.constrainsViewportToNearbyTraffic,
    t,
  ]);

  // followsCenter controls whether the map follows the focal position.
  // The tracked-flight page supplies a high-frequency inferred-position ref,
  // so the camera pans with the marker between low-frequency React publishes.
  // Other map modes retain the regular prop-driven setView behavior.
  useEffect(() => {
    if (!mapRef.current || !focalCenter || !followsCenter) return undefined;

    const map = mapRef.current;
    // Capture the sidebar occlusion once when centering on a focal target so
    // collapsing or expanding the floating desktop sidebar never jumps the map
    // camera. Explicit recenter or focal/zoom changes still read fresh state.
    const lockedOcclusionWidth = floatingSidebarAwareRef.current
      ? getFloatingSidebarOcclusionWidth(map)
      : 0;
    followOcclusionWidthRef.current = lockedOcclusionWidth;
    const resolveOffsetAwareView = (position = focalCenter, targetZoom?: number) => {
      const activeZoom =
        typeof targetZoom === "number" && Number.isFinite(targetZoom)
          ? targetZoom
          : Number.isFinite(map.getZoom?.())
            ? map.getZoom()
            : zoom;
      const targetCenter =
        lockedOcclusionWidth > 0
          ? getOffsetMapCenter(map, position, activeZoom, lockedOcclusionWidth)
          : ([position.lat, position.lon] as any);
      return { targetCenter, activeZoom };
    };
    const resolveCurrentFocalPosition = () => {
      if (glidesFocal) {
        return userLocationGlidePosition(focalGlideRef.current, Date.now()) ?? focalCenter;
      }
      const lat = Number(focalVisualPositionRef?.current?.lat);
      const lon = Number(focalVisualPositionRef?.current?.lon);
      return Number.isFinite(lat) && Number.isFinite(lon)
        ? { lat, lon }
        : focalCenter;
    };
    const setOffsetAwareView = () => {
      if ((map as any)._animatingZoom || (map.touchZoom as any)?._zooming) {
        return;
      }
      const { targetCenter, activeZoom } = resolveOffsetAwareView(
        resolveCurrentFocalPosition(),
      );
      map.invalidateSize();
      map.setView(targetCenter, activeZoom, {
        animate: false,
      });
    };

    setOffsetAwareView();
    const transitionSettleTimer = window.setTimeout(setOffsetAwareView, 320);

    // Mobile browsers can suspend / freeze the page when the user
    // switches apps or locks the screen. When the tab becomes visible
    // again the map's internal size and center can drift (especially
    // after a viewport resize triggered by the OS keyboard dismissing
    // or a virtual keyboard appearing). Re-applying the offset-aware
    // view on visibility resume + on bfcache restore keeps the focal
    // point pinned to the user's coords without waiting for the next
    // geolocation tick.
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setOffsetAwareView();
      }
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setOffsetAwareView();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      window.clearTimeout(transitionSettleTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, [
    focalVisualPositionRef || glidesFocal ? null : focalCenter,
    glidesFocal,
    followsCenter,
    zoom,
  ]);

  // Keep the camera panning smoothly with the focal aircraft's 60/120fps visual
  // motion without re-running setView() on every 10s poll (`focalMotionKey`),
  // which otherwise interrupts active pinch/wheel zoom gestures.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !followsCenter || !focalVisualPositionRef) return undefined;
    let lastVisualPosition: { lat: number; lon: number } | null = null;
    return subscribeAircraftMotionFrame((now) => {
      const keepsAnimating = () =>
        shouldAnimateAircraftVisualPosition(focalMotionRef?.current, now);
      const visualPosition = focalVisualPositionRef.current;
      const lat = Number(visualPosition?.lat);
      const lon = Number(visualPosition?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return keepsAnimating();
      }
      if (
        lastVisualPosition &&
        Math.abs(lastVisualPosition.lat - lat) < 0.00000001 &&
        Math.abs(lastVisualPosition.lon - lon) < 0.00000001
      ) {
        return keepsAnimating();
      }
      if ((map as any)._animatingZoom || (map.touchZoom as any)?._zooming) {
        return keepsAnimating();
      }
      lastVisualPosition = { lat, lon };
      const occlusionWidth = followOcclusionWidthRef.current;
      const activeZoom = map.getZoom();
      const targetCenter =
        occlusionWidth > 0
          ? getOffsetMapCenter(map, { lat, lon }, activeZoom, occlusionWidth)
          : ([lat, lon] as any);
      const targetPoint = map.latLngToContainerPoint(targetCenter);
      const centerPoint = map.getSize().divideBy(2);
      const offset = targetPoint.subtract(centerPoint);
      if (offset.x || offset.y) {
        map.panBy(offset, { animate: false, noMoveStart: true });
      }
      return keepsAnimating();
    });
  }, [focalMotionRef, focalMotionKey, focalVisualPositionRef, followsCenter, mapInstance]);

  useEffect(() => {
    const map = mapRef.current;
    const glide = focalGlideRef.current;
    if (!map || !followsCenter || !focalGlideKey || !glide) return undefined;
    const panToGlideTarget = () => {
      if ((map as any)._animatingZoom || (map.touchZoom as any)?._zooming) {
        return;
      }
      const remainingMs = glide.startedAt + glide.durationMs - Date.now();
      const occlusionWidth = followOcclusionWidthRef.current;
      const targetCenter =
        occlusionWidth > 0
          ? getOffsetMapCenter(map, glide.to, map.getZoom(), occlusionWidth)
          : ([glide.to.lat, glide.to.lon] as any);
      map.panTo(
        targetCenter,
        remainingMs > 16
          ? { animate: true, duration: remainingMs / 1000, easeLinearity: 1, noMoveStart: true }
          : { animate: false, noMoveStart: true },
      );
    };
    if ((map as any)._animatingZoom || (map.touchZoom as any)?._zooming) {
      map.once("zoomend", panToGlideTarget);
      return () => map.off("zoomend", panToGlideTarget);
    }
    panToGlideTarget();
    return undefined;
  }, [focalGlideKey, followsCenter, mapInstance]);

  // Clicks on the map background (not on an aircraft marker) clear the
  // preview selection. On a flight page the URL-tracked focal trace remains
  // mounted independently, so clearing a secondary preview never hides it.
  useEffect(() => {
    if (!mapInstance) return undefined;
    const handleMapClick = (event: any) => {
      // Click priority follows the z-order: aircraft > airport / navaid (their
      // own badge handlers, in a pane above airspace) > airspace. Aircraft live
      // on a pointer-events:none canvas, so their clicks land here — hit-test
      // them FIRST, before the airspace check, so a plane sitting over an OPEN
      // airspace still wins (the airspace fill underneath would otherwise grab
      // it). A miss falls through to airspace, then to a bare-tile clear.
      const hitAircraft = aircraftHitTestRef.current?.(event.containerPoint);
      if (hitAircraft) {
        if (typeof onSelectAircraft === "function") onSelectAircraft(hitAircraft);
        return;
      }
      // Airspace never covers another open card: with one open, the tap
      // only dismisses it.
      const otherCardOpen = Boolean(
        selectedAircraftId ||
          selectedAirportIcao ||
          selectedNavaidKey ||
          selectedReportingPointKey,
      );
      if (!otherCardOpen && showAirspaces && typeof onSelectAirspace === "function") {
        const airspaceIds = airspaceHitTestRef.current?.(event) || [];
        if (airspaceIds.length > 0) {
          onSelectAirspace(airspaceIds);
          return;
        }
      }
      if (selectedAircraftId && typeof onSelectAircraft === "function") {
        onSelectAircraft("");
      }
      if (selectedAirportIcao && typeof onSelectAirport === "function") {
        onSelectAirport("");
      }
      if (selectedNavaidKey && typeof onSelectNavaid === "function") {
        onSelectNavaid("");
      }
      if (selectedReportingPointKey && typeof onSelectReportingPoint === "function") {
        onSelectReportingPoint("");
      }
      if (selectedAirspaceId && typeof onSelectAirspace === "function") {
        onSelectAirspace("");
      }
    };
    mapInstance.on("click", handleMapClick);
    return () => {
      mapInstance.off("click", handleMapClick);
    };
  }, [
    mapInstance,
    onSelectAircraft,
    onSelectAirport,
    onSelectNavaid,
    onSelectReportingPoint,
    onSelectAirspace,
    showAirspaces,
    selectedAircraftId,
    selectedAirportIcao,
    selectedNavaidKey,
    selectedReportingPointKey,
    selectedAirspaceId,
  ]);

  const visibleAircraft = useMemo(() => {
    return getVisibleAircraft({
      aircraft,
      zoom,
    });
  }, [
    aircraft,
    zoom,
  ]);
  const aircraftCanvasMatchesFilters = useCallback(
    (ac: any) =>
      aircraftMatchesFilters(ac, { airborneFilter, typeFilter, altitudeLevel }),
    [airborneFilter, typeFilter, altitudeLevel],
  );
  const selectedAircraft = useMemo(
    () =>
      visibleAircraft.find(
        (item) => getAircraftIdentity(item) === selectedAircraftId,
      ) ||
      aircraft.find((item) => getAircraftIdentity(item) === selectedAircraftId) ||
      null,
    [aircraft, selectedAircraftId, visibleAircraft],
  );
  const selectionActive = Boolean(selectedAircraftId && selectedAircraft);
  const renderSelectedAircraftTrace = false;
  const feedLoadingActive = hasActiveMapLoadingSource({
    active: loadingOverlayActive,
    sources: loadingOverlaySources,
  });
  const visualRequirements = useMemo(
    () =>
      resolveMapVisualRequirements({
        feedLoading: feedLoadingActive,
        renderedAircraftCount: visibleAircraft.length,
        traceExpected:
          loadingOverlayVariant === "flight" && renderSelectedAircraftTrace,
      }),
    [
      feedLoadingActive,
      loadingOverlayVariant,
      renderSelectedAircraftTrace,
      visibleAircraft.length,
    ],
  );
  const visualRequirementKey = [
    visualGateKey,
    visualRequirements.aircraftMarkersRequired ? "aircraft" : "no-aircraft",
    visualRequirements.traceRequired ? "trace" : "no-trace",
    visibleAircraft.length,
    selectedAircraftId,
  ].join("|");

  useEffect(() => {
    if (initialVisualReady) {
      setVisualContentReady(true);
      return undefined;
    }
    if (!mapInstance) {
      setVisualContentReady(false);
      return undefined;
    }

    const { aircraftMarkersRequired, traceRequired } = visualRequirements;
    if (!aircraftMarkersRequired && !traceRequired) {
      setVisualContentReady(true);
      return undefined;
    }

    setVisualContentReady(false);
    let cancelled = false;
    let timer: number | null = null;
    const startedAt = window.performance.now();
    const mapContainer = mapInstance.getContainer?.() || null;
    const checkReadiness = () => {
      if (cancelled) return;
      const aircraftMarkersReady =
        !aircraftMarkersRequired ||
        Boolean(mapContainer?.querySelector(".aircraft-marker"));
      const traceReady =
        !traceRequired || Boolean(mapContainer?.querySelector(".aircraft-trace"));
      const timedOut =
        window.performance.now() - startedAt >=
        MAP_VISUAL_CONTENT_READY_CUTOFF_MS;

      if ((aircraftMarkersReady && traceReady) || timedOut) {
        setVisualContentReady(true);
        return;
      }

      timer = window.setTimeout(checkReadiness, MAP_VISUAL_CONTENT_POLL_MS);
    };

    timer = window.setTimeout(checkReadiness, 0);
    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [
    initialVisualReady,
    mapInstance,
    visualRequirementKey,
    visualRequirements,
  ]);
  useEffect(() => {
    if (!mapInstance) {
      setLeafletZoom(zoom);
      return undefined;
    }
    const commitZoom = () => {
      const nextZoom = Number(mapInstance.getZoom?.());
      if (!Number.isFinite(nextZoom)) return;
      const quantized = Math.round(nextZoom * 4) / 4;
      setLeafletZoom((current) =>
        Math.abs(current - quantized) < 0.01 ? current : quantized,
      );
    };
    commitZoom();
    // Commit React zoom state strictly after continuous interaction settles
    // so AirportMap / AirportSurfaceLayer / NearbyAirportLayer never re-render mid-zoom.
    const unsubscribeGate = subscribeMapInteractionGate(mapInstance, {
      onSettle: commitZoom,
    });
    return () => {
      unsubscribeGate();
    };
  }, [mapInstance, zoom]);
  const useNavaidCountTiles = shouldUseNavaidCountTiles({
    fullTraceMode: fullTraceContext,
    zoom: leafletZoom,
  });
  const contextTiles = useAviationContextTiles({
    map: mapInstance,
    enabled: contextTileOverlays,
    airspacesEnabled: showAirspaces,
    navaidsEnabled: showNavaidMarkers && !useNavaidCountTiles,
    navaidCountsEnabled: showNavaidMarkers && useNavaidCountTiles,
    refreshKey: contextTileRefreshKey,
  });
  const loadedAirspaces = useMemo(() => {
    if (!contextTileOverlays) return airspaces;
    const seen = new Set();
    return [...airspaces, ...contextTiles.airspaces].filter((item) => {
      const key = item?.id || item?.name;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [airspaces, contextTileOverlays, contextTiles.airspaces]);
  const airspaceAnchorLat = icao ? lat : null;
  const airspaceAnchorLon = icao ? lon : null;
  const renderedAirspaces = useMemo(
    () =>
      filterAirspacesForLevel(loadedAirspaces, airspaceLevel, {
        anchor: { lat: airspaceAnchorLat, lon: airspaceAnchorLon },
      }),
    [airspaceAnchorLat, airspaceAnchorLon, airspaceLevel, loadedAirspaces],
  );
  const selectableAirspaceIds = useMemo(
    () => renderedAirspaces.map((item) => String(item?.id || "")).filter(Boolean),
    [renderedAirspaces],
  );
  const renderedNavaids = useMemo(() => {
    if (!contextTileOverlays) return nearbyNavaids;
    const seen = new Set();
    return [...nearbyNavaids, ...contextTiles.navaids].filter((item) => {
      const key = item?.id || `${item?.ident}:${item?.lat}:${item?.lon}`;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [contextTileOverlays, contextTiles.navaids, nearbyNavaids]);
  const contextSignature = useMemo(
    () =>
      JSON.stringify({
        airspaces: contextTiles.airspaces.map((item) => item?.id || item?.name),
        navaids: contextTiles.navaids.map(
          (item) => item?.id || `${item?.ident}:${item?.lat}:${item?.lon}`,
        ),
        navaidCounts: contextTiles.navaidCounts.map(
          (item) => item?.key || `${item?.z}:${item?.x}:${item?.y}`,
        ),
      }),
    [contextTiles.airspaces, contextTiles.navaidCounts, contextTiles.navaids],
  );

  useEffect(() => {
    if (!contextTileOverlays || typeof onContextTilesChange !== "function") {
      return;
    }
    onContextTilesChange({
      airspaces: contextTiles.airspaces,
      navaids: contextTiles.navaids,
      navaidCounts: contextTiles.navaidCounts,
      loading: contextTiles.loading,
      error: contextTiles.error,
    });
  }, [
    contextSignature,
    contextTileOverlays,
    contextTiles.error,
    contextTiles.loading,
    onContextTilesChange,
    contextTiles.airspaces,
    contextTiles.navaidCounts,
    contextTiles.navaids,
  ]);

  const overlayTheme = getMapOverlayTheme(currentTheme);
  const runwayAnnotationVisibility = resolveRunwayAnnotationVisibility({
    showRunwayBeams,
  });
  const effectiveRunwayMap = useMemo(
    () => buildRunwayMapFromSurfaceMap(surfaceMap, runwayMap) || runwayMap,
    [runwayMap, surfaceMap],
  );
  const activeRunwayTrackerRef = useRef<ActiveRunwayTracker | null>(null);
  const stableActiveRunwaysRef = useRef<ActiveRunwayAnalysis | null>(null);
  const activeRunways = useMemo(() => {
    if (!runwayAnnotationVisibility.showBeams) {
      return null;
    }
    if (externalActiveRunways !== undefined) {
      return externalActiveRunways;
    }
    if (!effectiveRunwayMap?.runways?.length) {
      return null;
    }
    if (!activeRunwayTrackerRef.current) {
      activeRunwayTrackerRef.current = new ActiveRunwayTracker();
    }
    const next = activeRunwayTrackerRef.current.update({
      runwayMap: effectiveRunwayMap,
      aircraft,
      metar: hazeWeather,
      airportElevationFt,
    });
    if (
      stableActiveRunwaysRef.current &&
      stableActiveRunwaysRef.current.signature === next.signature
    ) {
      return stableActiveRunwaysRef.current;
    }
    stableActiveRunwaysRef.current = next;
    return next;
  }, [
    aircraft,
    airportElevationFt,
    effectiveRunwayMap,
    externalActiveRunways,
    hazeWeather,
    runwayAnnotationVisibility.showBeams,
  ]);
  const nearbyAirportLayerDisplay = useMemo(
    () =>
      resolveNearbyAirportLayerDisplay({
        nearbyAirports,
        zoom: leafletZoom,
      }),
    [nearbyAirports, leafletZoom],
  );
  const mapVisualReady = resolveMapVisualReady({
    mapCreated: Boolean(mapInstance),
    tilesReady: mapTilesReady,
    aircraftMarkersRequired: visualRequirements.aircraftMarkersRequired,
    aircraftMarkersReady: visualContentReady,
    traceRequired: visualRequirements.traceRequired,
    traceReady: visualContentReady,
  });
  const [airportTrafficCutoffReached, setAirportTrafficCutoffReached] =
    useState(false);
  useEffect(() => {
    setAirportTrafficCutoffReached(false);
    if (loadingOverlayVariant !== "airport" || initialVisualReady) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setAirportTrafficCutoffReached(true);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [initialVisualReady, loadingOverlayVariant, visualGateKey]);

  const airportInitialTrafficReady =
    loadingOverlayVariant !== "airport" ||
    initialVisualReady ||
    !loadingOverlaySources?.trafficLoading ||
    airportTrafficCutoffReached;

  const overlayMapReady =
    Boolean(mapInstance) &&
    (initialVisualReady || (mapVisualReady && airportInitialTrafficReady)) &&
    // For the flight page (deferUntilFocal), the map isn't "ready to reveal"
    // until it actually has a focal center to show. Without this, once tiles
    // load the map-covering loading overlay (mode "map") flips to the
    // non-covering "feed" state and the fallback (LAX) view shows through —
    // especially on SPA nav between flights, where initialVisualReady stays
    // latched from the previous map so the new one reads ready immediately.
    !(deferUntilFocal && !focalCenter);
  useEffect(() => {
    if (mapVisualReady && airportInitialTrafficReady) {
      setInitialVisualReady(true);
    }
  }, [airportInitialTrafficReady, mapVisualReady]);
  const loadingOverlayState = useResolvedMapLoadingOverlay({
    mapReady: overlayMapReady,
    variant: loadingOverlayVariant,
    active: loadingOverlayActive,
    sources: { ...loadingOverlaySources, flightTerminalReason },
  });
  const loadingPresentation =
    resolveMapLoadingPresentation(loadingOverlayState as any);
  // The shell owns the sidebar, while this component owns the visual map gate.
  // Surface the blocking map state so the shell can show a structural sidebar
  // placeholder rather than a completed-looking sidebar beside a covered map.
  const mainContentLoading = Boolean(
    loadingOverlayState.mode === "map" &&
      loadingOverlayPlayback.visible &&
      !loadingOverlayPlayback.exiting,
  );
  useEffect(() => {
    onMainContentLoadingChange?.(mainContentLoading);
  }, [mainContentLoading, onMainContentLoadingChange]);
  const { mapVisible } = resolveMapSurfaceVisibility({
    loadingOverlayVisible: loadingOverlayPlayback.visible,
    loadingOverlayExiting: loadingOverlayPlayback.exiting,
  });
  const loadingOverlayCopy = useMapLoadingOverlayText({
    mode: loadingOverlayState.mode,
    reason: loadingOverlayState.reason,
    variant: loadingOverlayVariant,
    callsign: loadingOverlayCallsign,
  });
  const handleLoadingOverlayVisibleChange = useCallback((nextVisible, state) => {
    const next = {
      visible: Boolean(nextVisible),
      exiting: Boolean(state?.exiting),
    };
    setLoadingOverlayPlayback((current) =>
      current.visible === next.visible && current.exiting === next.exiting
        ? current
        : next,
    );
  }, []);
  const sunLight = useSunLight(mapInstance);
  const sunElevationDeg = sunLight?.elevationDeg;
  const sunTint = useMemo(
    () => resolveSunLightTint(sunElevationDeg, currentTheme),
    [sunElevationDeg, currentTheme],
  );
  const hazeDensity = useMemo(
    () => resolveWeatherHazeDensity(hazeWeather as HazeWeather | null, hazeWeatherRaw),
    [hazeWeather, hazeWeatherRaw],
  );
  const volumetricAtmosphere = useMemo(
    () =>
      resolveVolumetricAtmosphereState({
        theme: currentTheme,
        weather: hazeWeather as VolumetricAtmosphereWeather | null,
        rawMetar: hazeWeatherRaw,
        sunLight,
      }),
    [currentTheme, hazeWeather, hazeWeatherRaw, sunLight],
  );
  const handleMapTileReadinessChange = useCallback((state) => {
    setMapTilesReady(Boolean(state?.ready));
  }, []);

  return (
    <div className="relative h-full w-full bg-atc-bg">
      <div
        ref={mapEl}
        className="airport-map-surface h-full w-full"
        aria-hidden={!mapVisible}
        style={{
          opacity: mapVisible ? 1 : 0,
          pointerEvents: mapVisible ? undefined : "none",
        }}
      />

      {mapInstance && (
        <MapContext.Provider value={mapInstance}>
          <MapTileLayers
            theme={currentTheme}
            locale={locale}
            labelLevel={mapLabelLevel}
            baseLayer={baseLayer}
            selectionActive={selectionActive}
            atmosphericHaze={showAtmosphericHaze}
            hazeDensity={hazeDensity}
            volumetricAtmosphere={volumetricAtmosphere}
            sunTint={sunTint}
            sunLight={sunLight}
            onReadinessChange={handleMapTileReadinessChange}
          />
          <AirspaceLayer
            airspaces={renderedAirspaces}
            selectableAirspaceIds={selectableAirspaceIds}
            visible={showAirspaces}
            showBoundaryLabels={false}
            selectedAirspaceId={selectedAirspaceId}
            hitTestRef={airspaceHitTestRef}
          />
          <AirportSurfaceLayer
            runwayMap={runwayMap}
            surfaceMap={surfaceMap}
            theme={currentTheme}
            zoom={leafletZoom}
          />
          <AirportGroundLightingLayer
            runwayMap={runwayMap}
            surfaceMap={surfaceMap}
            nearbyAirports={nearbyAirportLayerDisplay.airports}
            theme={currentTheme}
            enabled={runwayAnnotationVisibility.showBeams}
            activeRunways={activeRunways}
          />
          {icao && (
            <AirportMarker
              lat={lat}
              lon={lon}
              icao={icao}
              airport={airport}
            />
          )}
          <NearbyAirportLayer
            airports={nearbyAirportLayerDisplay.airports}
            zoom={leafletZoom}
            selectedIcao={selectedAirportIcao}
            onSelectAirport={onSelectAirport}
            showAirportBadges={nearbyAirportLayerDisplay.showAirportBadges}
            showRunwayBadges={nearbyAirportLayerDisplay.showRunwayBadges}
          />
          <NavaidLabelLayer
            navaids={renderedNavaids}
            visible={showNavaidMarkers && !useNavaidCountTiles}
            selectedNavaidKey={selectedNavaidKey}
            onSelectNavaid={onSelectNavaid}
          />
          <ReportingPointLabelLayer
            points={reportingPoints}
            visible={showReportingPoints && reportingPoints.length > 0}
            selectedReportingPointKey={selectedReportingPointKey}
            onSelectReportingPoint={onSelectReportingPoint}
          />
          <GlassBendPauseLayer />
          <MapBadgeCollisionLayer
            refreshKey={[
              selectedAirportIcao,
              selectedNavaidKey,
              selectedReportingPointKey,
              selectedAirspaceId,
              showNavaidMarkers ? "navaid-on" : "navaid-off",
              showReportingPoints && reportingPoints.length
                ? "reporting-on"
                : "reporting-off",
              nearbyAirportLayerDisplay.showAirportBadges ? "airport-on" : "airport-off",
              renderedNavaids.length,
              reportingPoints.length,
              nearbyAirportLayerDisplay.airports.length,
              leafletZoom,
            ].join("|")}
          />
          <NavaidCountLayer
            counts={contextTiles.navaidCounts}
            visible={showNavaidMarkers && useNavaidCountTiles}
          />
          <RunwayAnnotationLayer
            runwayMap={runwayMap}
            surfaceMap={surfaceMap}
            theme={currentTheme}
            zoom={leafletZoom}
            compact={compactRunwayAnnotations}
            showBeams={runwayAnnotationVisibility.showBeams}
            showBadges={false}
            showCenterlines={compactRunwayAnnotations}
            activeRunways={activeRunways}
          />
          <MapRangeLegend />
          <UserLocationMarker
            location={userLocation}
            glideRef={glidesFocal ? focalGlideRef : null}
          />
          {children}
          <AircraftCanvasLayer
            aircraft={visibleAircraft}
            theme={currentTheme}
            selectedAircraftId={selectedAircraftId}
            focalAircraftId={focalAircraftId}
            focalVisualPosition={focalVisualPosition}
            focalVisualPositionRef={focalVisualPositionRef}
            selectionActive={selectionActive}
            traceActive={renderSelectedAircraftTrace}
            showCallsigns={showCallsigns}
            matchesFilters={aircraftCanvasMatchesFilters}
            hitTestRef={aircraftHitTestRef}
            sun={sunLight}
          />
        </MapContext.Provider>
      )}

      {mapInstance && (
        <MapAttribution
          color={overlayTheme.attributionColor}
          shadowColor={overlayTheme.labelShadowColor}
          hidden={!mapVisible}
        />
      )}

      <MapLoadingOverlay
        active={loadingPresentation.overlayActive}
        variant={loadingOverlayVariant}
        onVisibleChange={handleLoadingOverlayVisibleChange}
        {...loadingOverlayCopy}
      />
    </div>
  );
}
