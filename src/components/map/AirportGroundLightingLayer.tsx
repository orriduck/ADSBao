import { useEffect, useMemo } from "react";
import L from "leaflet";
import { AIRPORT_MAP_PANES } from "../../config/airportMap";
import { ZOOM_DETAIL } from "../../utils/airportMapDisplay";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import { subscribeMapInteractionGate } from "@/mechanisms/map/mapInteractionGate";
import {
  buildRenderableAirportSurfaceFeatureCollection,
  buildRunwayMapFromSurfaceMap,
} from "@/models/airport/runwayAnnotationModel";
import {
  buildRunwayGroundLightingCollection,
  runwayEdgeGapPx,
  runwayLightLineStyle,
  runwayReilRadius,
} from "@/models/airport/runwayGroundLightingModel";
import {
  safeAddToMap,
  safeRemoveFromMap,
} from "@/mechanisms/map/leafletLayerSafety";
import { useMapInstance } from "./MapContext";

// Crisp, performance-safe night lighting. SVG paths so colors resolve straight
// from the --atc-runway-light-* CSS tokens (theme-reactive) and dashArray is
// guaranteed; "edge lights" are a single DASHED line, not point markers. No
// blur, no glow, no dim polygon. Leaflet reprojects the static geometry on
// pan/zoom without recompute, so there is no per-frame work — only the REIL
// strobes animate (a handful of points toggled by one shared timer).

const REIL_FLASH_MS = 640;
const REIL_ON_OPACITY = 0.95;

const TAXIWAY_BLUE_STYLE = {
  color: "var(--atc-runway-light-blue)",
  weight: 1.4,
  opacity: 0.62,
  lineCap: "round" as const,
  fill: false,
};

const TAXIWAY_GREEN_STYLE = {
  color: "var(--atc-runway-light-green)",
  weight: 1.25,
  opacity: 0.88,
  dashArray: "1.5 4",
  lineCap: "round" as const,
  fill: false,
};

const runwayLightStyle = (pass: "halo" | "core", zoom: number) => {
  const devicePixelRatio =
    typeof window !== "undefined"
      ? Math.min(window.devicePixelRatio || 1, 2)
      : 1;
  return (feature: any) => {
    const edgeGap = runwayEdgeGapPx(feature?.properties, zoom);
    if (feature?.geometry?.type === "Point") return { radius: runwayReilRadius(edgeGap) };
    return runwayLightLineStyle(
      feature?.properties?.role,
      edgeGap,
      pass,
      devicePixelRatio,
      Boolean(feature?.properties?.inactive),
    );
  };
};

const isTaxiwayFeature = (feature: Record<string, any>) => {
  const kind = String(feature?.properties?.kind || "");
  return kind === "taxiway" || kind === "taxilane";
};

export default function AirportGroundLightingLayer({
  runwayMap = null,
  surfaceMap = null,
  theme = "dark",
  zoom,
  enabled = true,
  activeRunways = null,
}: Record<string, any>) {
  const map = useMapInstance();

  // Night lighting only renders in the dark theme when the active-runways
  // toggle is enabled, at airport-detail zoom and closer.
  const lightsVisible = Boolean(enabled) && theme === "dark" && Number(zoom) >= ZOOM_DETAIL;

  const annotationRunwayMap = useMemo(
    () => buildRunwayMapFromSurfaceMap(surfaceMap, runwayMap) || runwayMap,
    [runwayMap, surfaceMap],
  );
  const surfaceFeatures = useMemo(
    () => buildRenderableAirportSurfaceFeatureCollection(surfaceMap, runwayMap),
    [runwayMap, surfaceMap],
  );
  const activeRunwaySignature = activeRunways?.signature || "none";
  const runwayLighting = useMemo(
    () => buildRunwayGroundLightingCollection(annotationRunwayMap, activeRunways),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [annotationRunwayMap, activeRunwaySignature],
  );
  const taxiwayLines = useMemo(() => {
    const features = (surfaceFeatures?.features || []).filter((feature: Record<string, any>) =>
      isTaxiwayFeature(feature),
    );
    return { type: "FeatureCollection", features };
  }, [surfaceFeatures]);

  useEffect(() => {
    if (!map || !lightsVisible) return undefined;
    if (!runwayLighting.features.length && !taxiwayLines.features.length) {
      return undefined;
    }

    const pane = ensureAirportMapPane(map, AIRPORT_MAP_PANES.runwayLights);
    const renderer = L.svg({ pane, padding: 0.5 } as any);
    renderer.addTo(map);
    const group = L.layerGroup();
    const reilMarkers: any[] = [];

    // Taxiways: thin blue edge under a green dashed centerline (same geometry,
    // both thinner than the runway so the runway stays dominant).
    if (taxiwayLines.features.length) {
      group.addLayer(
        L.geoJSON(taxiwayLines as any, {
          renderer,
          interactive: false,
          style: () => ({ ...TAXIWAY_BLUE_STYLE }),
        } as any),
      );
      group.addLayer(
        L.geoJSON(taxiwayLines as any, {
          renderer,
          interactive: false,
          style: () => ({ ...TAXIWAY_GREEN_STYLE }),
        } as any),
      );
    }

    // Runway edges / centerline / end bars: a lightweight vector halo pass
    // under the crisp core lights (no full-pane CSS blur) + REIL strobes.
    // Sizes follow the on-screen runway width and restyle on every zoomend.
    const runwayLayers: any[] = [];
    const initialZoom = map.getZoom();
    if (runwayLighting.features.length) {
      const halo = L.geoJSON(runwayLighting as any, {
        renderer,
        interactive: false,
        filter: (feature: any) => feature?.geometry?.type !== "Point",
        style: runwayLightStyle("halo", initialZoom),
      } as any);
      const core = L.geoJSON(runwayLighting as any, {
        renderer,
        interactive: false,
        style: runwayLightStyle("core", initialZoom),
        pointToLayer: (feature: any, latlng: any) => {
          const marker = L.circleMarker(latlng, {
            renderer,
            interactive: false,
            color: "var(--atc-runway-light-white)",
            fillColor: "var(--atc-runway-light-white)",
            fill: true,
            fillOpacity: REIL_ON_OPACITY,
            opacity: REIL_ON_OPACITY,
            stroke: false,
            weight: 0,
          } as any);
          if (feature?.properties?.role === "reil") reilMarkers.push(marker);
          return marker;
        },
      } as any);
      group.addLayer(halo);
      group.addLayer(core);
      runwayLayers.push(halo, core);
    }

    const added = safeAddToMap(group, map, { label: "AirportGroundLightingLayer" });
    if (!added) {
      renderer.remove();
      return undefined;
    }
    const restyleRunwayLights = () => {
      const [halo, core] = runwayLayers;
      const currentZoom = map.getZoom();
      if (!halo || !core || !Number.isFinite(currentZoom)) return;
      halo.setStyle(runwayLightStyle("halo", currentZoom));
      core.setStyle(runwayLightStyle("core", currentZoom));
    };
    const unsubscribeGate = subscribeMapInteractionGate(map, {
      onSettle: restyleRunwayLights,
    });

    // REIL flash: one shared ~1.5 Hz timer toggling a few points. Honors
    // prefers-reduced-motion (left steady-on). Touches only the REIL elements,
    // so it does not force a full-map repaint.
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let flashTimer = 0;
    if (reilMarkers.length && !prefersReducedMotion) {
      let on = true;
      flashTimer = window.setInterval(() => {
        on = !on;
        const value = on ? REIL_ON_OPACITY : 0.06;
        for (const marker of reilMarkers) {
          try {
            marker.setStyle({ fillOpacity: value, opacity: value });
          } catch {
            // marker removed mid-cycle — ignore
          }
        }
      }, REIL_FLASH_MS);
    }

    return () => {
      unsubscribeGate();
      if (flashTimer) window.clearInterval(flashTimer);
      safeRemoveFromMap(group, map);
      renderer.remove();
    };
  }, [map, lightsVisible, runwayLighting, taxiwayLines]);

  return null;
}
