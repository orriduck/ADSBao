import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { AIRPORT_MAP_ZOOM } from "../../config/aviation";
import { AIRPORT_MAP_PANES } from "../../config/airportMap";
import { ZOOM_DETAIL } from "../../utils/airportMapDisplay";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import { buildRenderableAirportSurfaceFeatureCollection } from "@/models/airport/runwayAnnotationModel";
import {
  safeAddToMap,
  safeRemoveFromMap,
} from "@/mechanisms/map/leafletLayerSafety";
import { useMapInstance } from "./MapContext";

const airportSurfaceClassName = (kind: string) =>
  `airport-surface-feature airport-surface-feature--${kind}`;

const shouldShowAirportSurfaceForZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  return !Number.isFinite(numericZoom) || numericZoom > AIRPORT_MAP_ZOOM.approach;
};

const shouldRenderAirportSurfaceFeature = (
  feature: Record<string, any>,
  nightLighting: boolean,
) => {
  const kind = String(feature?.properties?.kind || "");
  // At night, taxiways are drawn as lit green/blue lines by
  // AirportGroundLightingLayer — suppress the generic pavement line here.
  if (nightLighting && (kind === "taxiway" || kind === "taxilane")) return false;
  return (
    kind === "runway" ||
    kind === "taxiway" ||
    kind === "taxilane" ||
    kind === "apron"
  );
};

type SurfacePalette = {
  runwayStroke: string;
  runwayFill: string;
  apronStroke: string;
  apronFill: string;
  taxilaneLine: string;
  taxiwayLine: string;
};

function resolveSurfacePalette(map: any, theme: string): SurfacePalette {
  const isLight = theme === "light";
  const fallback: SurfacePalette = isLight
    ? {
        runwayStroke: "#475569",
        runwayFill: "#cbd5e1",
        apronStroke: "#94a3b8",
        apronFill: "#e2e8f0",
        taxilaneLine: "#94a3b8",
        taxiwayLine: "#64748b",
      }
    : {
        runwayStroke: "#64748b",
        runwayFill: "#1e293b",
        apronStroke: "#334155",
        apronFill: "#141a24",
        taxilaneLine: "#475569",
        taxiwayLine: "#64748b",
      };
  const el = map?.getContainer?.() ?? (typeof document !== "undefined" ? document.documentElement : null);
  if (!el || typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return fallback;
  }
  const style = window.getComputedStyle(el);
  const read = (prop: string, fb: string) => style.getPropertyValue(prop).trim() || fb;
  return {
    runwayStroke: read("--airport-surface-runway-stroke", fallback.runwayStroke),
    runwayFill: read("--airport-surface-runway-fill", fallback.runwayFill),
    apronStroke: read("--airport-surface-apron-stroke", fallback.apronStroke),
    apronFill: read("--airport-surface-apron-fill", fallback.apronFill),
    taxilaneLine: read("--airport-surface-taxilane-line", fallback.taxilaneLine),
    taxiwayLine: read("--airport-surface-taxiway-line", fallback.taxiwayLine),
  };
}

const airportSurfaceStyle = (
  feature: Record<string, any>,
  theme: string,
  nightLighting: boolean,
  midZoom: boolean,
  palette: SurfacePalette,
) => {
  const kind = String(feature?.properties?.kind || "");
  const geometryType = String(feature?.geometry?.type || "");
  const polygon = geometryType === "Polygon" || geometryType === "MultiPolygon";
  const isLight = theme === "light";

  if (kind === "runway") {
    // Runway stroke graduates with zoom:
    //   far  (<= approach)      full stroke — the runway is the only cue
    //   mid  (approach..detail) thin clean bar — a wide bar reads unnatural here
    //   detail dark (night)     dim full-width body under the bright dashed edges
    const baseWeight = isLight ? (polygon ? 1.8 : 2.4) : polygon ? 5.6 : 6.2;
    let weight = baseWeight;
    let opacity = isLight ? 0.28 : 0.68;
    if (nightLighting) {
      opacity = 0.34;
    } else if (midZoom) {
      weight = isLight ? 1.4 : 1.8;
      opacity = isLight ? 0.42 : 0.6;
    }
    return {
      className: airportSurfaceClassName(kind),
      color: palette.runwayStroke,
      fill: false,
      fillColor: palette.runwayFill,
      fillOpacity: 0,
      lineCap: "round",
      lineJoin: "round",
      opacity,
      stroke: true,
      weight,
    };
  }

  if (kind === "apron") {
    return {
      className: airportSurfaceClassName(kind),
      color: palette.apronStroke,
      fill: true,
      fillColor: palette.apronFill,
      fillOpacity: isLight ? 0.42 : 0.5,
      lineCap: "round",
      lineJoin: "round",
      opacity: isLight ? 0.5 : 0.6,
      stroke: true,
      weight: isLight ? 0.7 : 0.8,
    };
  }

  if (kind === "taxilane") {
    return {
      className: airportSurfaceClassName(kind),
      color: palette.taxilaneLine,
      fill: false,
      lineCap: "round",
      lineJoin: "round",
      opacity: isLight ? 0.3 : 0.54,
      stroke: true,
      weight: isLight ? 1.15 : 1.05,
    };
  }

  return {
    className: airportSurfaceClassName(kind || "taxiway"),
    color: palette.taxiwayLine,
    fill: false,
    lineCap: "round",
    lineJoin: "round",
    opacity: isLight ? 0.34 : 0.58,
    stroke: true,
    weight: isLight ? 1.25 : 1.15,
  };
};

export default function AirportSurfaceLayer({
  runwayMap = null,
  surfaceMap = null,
  theme = "dark",
  zoom,
}: Record<string, any>) {
  const map = useMapInstance();
  const layerRef = useRef(null);
  const surfaceFeatures = useMemo(
    () => buildRenderableAirportSurfaceFeatureCollection(surfaceMap, runwayMap),
    [runwayMap, surfaceMap],
  );
  // Night lighting is on in the dark theme at airport-detail zoom and closer;
  // taxiway pavement lines are then suppressed (the lighting layer draws lit
  // green/blue taxiways) and the runway pavement dims under the bright edges.
  const detailZoom = Number(zoom) >= ZOOM_DETAIL;
  const nightLighting = theme === "dark" && detailZoom;
  // Second-level ("airport") zoom band, between the wide approach view and the
  // detail view — the runway is drawn as a thin clean bar here.
  const midZoom =
    Number(zoom) > AIRPORT_MAP_ZOOM.approach && Number(zoom) < ZOOM_DETAIL;
  const surfaceVisible = useMemo(
    () => shouldShowAirportSurfaceForZoom(zoom),
    [zoom],
  );

  const themeRef = useRef(theme);
  themeRef.current = theme;
  const midZoomRef = useRef(midZoom);
  midZoomRef.current = midZoom;

  useEffect(() => {
    if (!map || !surfaceFeatures?.features?.length) return undefined;
    if (!surfaceVisible) return undefined;

    safeRemoveFromMap(layerRef.current, map);
    const pane = ensureAirportMapPane(map, AIRPORT_MAP_PANES.surface);
    const palette = resolveSurfacePalette(map, themeRef.current);
    const renderer = L.canvas({ pane, padding: 0.5 } as any);
    renderer.addTo(map);

    const layer = L.geoJSON(surfaceFeatures as any, {
      interactive: false,
      renderer,
      filter(feature) {
        return shouldRenderAirportSurfaceFeature(
          feature as Record<string, any>,
          nightLighting,
        );
      },
      style(feature) {
        return airportSurfaceStyle(
          feature as Record<string, any>,
          themeRef.current,
          nightLighting,
          midZoomRef.current,
          palette,
        );
      },
    } as any);

    const added = safeAddToMap(layer, map, { label: "AirportSurfaceLayer" });
    if (!added) {
      renderer.remove();
      return undefined;
    }
    layerRef.current = layer;

    return () => {
      safeRemoveFromMap(layer, map);
      renderer.remove();
      layerRef.current = null;
    };
  }, [map, surfaceFeatures, surfaceVisible, nightLighting]);

  useEffect(() => {
    const layer = layerRef.current as any;
    if (!map || !layer || typeof layer.setStyle !== "function") return;
    const palette = resolveSurfacePalette(map, theme);
    layer.setStyle((feature: Record<string, any>) =>
      airportSurfaceStyle(feature, theme, nightLighting, midZoom, palette),
    );
  }, [map, theme, nightLighting, midZoom, detailZoom]);

  return null;
}
