import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { useMapInstance } from "./MapContext";
import { AIRPORT_MAP_ZOOM } from "../../config/aviation";
import {
  AIRPORT_MAP_PANES,
  RUNWAY_ANNOTATION_STYLE_CONFIG,
} from "../../config/airportMap";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import { createRunwayBeamGradientController } from "@/mechanisms/map/runwayBeamGradientController";
import {
  buildActiveRunwayApproachGuides,
  buildRunwayApproachVisualization,
  buildRunwayCenterlineCollection,
  buildRunwayEndLabels,
  buildRunwayMapFromSurfaceMap,
} from "@/models/airport/runwayAnnotationModel";

const escapeHtml = (value: unknown) =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

const compactRunwayLineStyle = () => ({
  color: "var(--nearby-runway-line)",
  weight: 3,
  opacity: 0.5,
});

const runwayLineStyle = (theme: string, compact: boolean) =>
  compact
    ? compactRunwayLineStyle()
    : RUNWAY_ANNOTATION_STYLE_CONFIG.lineStyles[theme] ||
      RUNWAY_ANNOTATION_STYLE_CONFIG.lineStyles.dark;

const runwayBeamColor = (theme: string) =>
  RUNWAY_ANNOTATION_STYLE_CONFIG.beamColors[theme] ||
  RUNWAY_ANNOTATION_STYLE_CONFIG.beamColors.dark;

const isWideAirportZoom = (zoom: unknown) => {
  const numericZoom = Number(zoom);
  return Number.isFinite(numericZoom) && numericZoom <= AIRPORT_MAP_ZOOM.approach;
};

const runwayLabelIcon = (ident: string, theme: string) =>
  L.divIcon({
    className: `runway-end-label runway-end-label--${theme}`,
    html: `<span class="notranslate" translate="no">${escapeHtml(ident)}</span>`,
    iconSize: [34, 18],
    iconAnchor: [17, 22],
  });

const activeRunwayBadgeIcon = (ident: string, theme: string) =>
  L.divIcon({
    className: `runway-active-badge runway-active-badge--${theme}`,
    html: `<span class="runway-active-badge__pill notranslate" translate="no">${escapeHtml(ident)}</span>`,
    iconSize: [40, 20],
    iconAnchor: [20, 10],
  });

const distanceTickLabelIcon = (label: string, theme: string) =>
  L.divIcon({
    className: `runway-distance-tick-label runway-distance-tick-label--${theme}`,
    html: `<span class="notranslate" translate="no">${escapeHtml(label)}</span>`,
    iconSize: [44, 14],
    iconAnchor: [22, 7],
  });

const activeGuideFeatureStyle = (feature: any, theme: string) => {
  const role = String(feature?.properties?.guideRole || "");
  const isLight = theme === "light";

  if (role === "feather") {
    return isLight
      ? {
          fill: true,
          fillColor: "#0f172a",
          fillOpacity: 0.065,
          color: "#0f172a",
          weight: 0.75,
          opacity: 0.22,
        }
      : {
          fill: true,
          fillColor: "#e2e8f0",
          fillOpacity: 0.06,
          color: "#f8fafc",
          weight: 0.7,
          opacity: 0.16,
        };
  }

  if (role === "tick") {
    const nm = Number(feature?.properties?.distanceNm || 5);
    const opacity = nm >= 10 ? (isLight ? 0.32 : 0.28) : isLight ? 0.56 : 0.46;
    return {
      fill: false,
      color: isLight ? "#1e293b" : "#e2e8f0",
      weight: nm === 5 ? 1.4 : 1.15,
      opacity,
      lineCap: "round" as const,
    };
  }

  // Three-stage tapered extended centerline
  if (role === "guide-near") {
    return {
      fill: false,
      color: isLight ? "#0f172a" : "#f1f5f9",
      weight: isLight ? 1.65 : 1.5,
      opacity: isLight ? 0.78 : 0.72,
      dashArray: isLight ? "7 5" : "5 6",
      lineCap: "round" as const,
    };
  }
  if (role === "guide-mid") {
    return {
      fill: false,
      color: isLight ? "#1e293b" : "#e2e8f0",
      weight: isLight ? 1.35 : 1.25,
      opacity: isLight ? 0.46 : 0.42,
      dashArray: isLight ? "7 7" : "5 7",
      lineCap: "round" as const,
    };
  }
  return {
    fill: false,
    color: isLight ? "#334155" : "#cbd5e1",
    weight: isLight ? 1.15 : 1.05,
    opacity: isLight ? 0.22 : 0.18,
    dashArray: "5 9",
    lineCap: "round" as const,
  };
};

const isLeafletLayer = (layer: unknown): layer is L.Layer =>
  Boolean(
    layer &&
      typeof (layer as L.Layer).addTo === "function" &&
      typeof (layer as L.Layer).remove === "function",
  );

// Dispatches on the `kind` returned by buildRunwayApproachVisualization:
// light theme draws a dashed extended centerline; dark theme keeps the
// glowing wedge + gradient controller. The pipelines are different
// enough (polyline vs. polygon + per-frame gradient) that a single
// style block would be artificial.
const buildApproachLayer = ({ kind, data, map, theme }: Record<string, any>) => {
  if (kind === "approach-lines") {
    const layer = L.geoJSON(data as any, {
      interactive: false,
      style(feature) {
        return {
          className: "runway-approach-line",
          color: "var(--runway-approach-line)",
          weight: 1.4,
          opacity: feature?.properties?.beamOpacity != null
            ? Math.min(1, 0.55 + Number(feature.properties.beamOpacity))
            : 0.95,
          dashArray: "6 8",
          lineCap: "butt",
          lineJoin: "round",
        };
      },
    });
    return { layer, beamLayer: null, beamRenderer: null };
  }

  // Extra renderer padding so beams that extend past the viewport edge
  // aren't clipped — default 0.1 is ~80px but beams can reach ~408px.
  const beamRenderer = L.svg({ padding: 1 });
  beamRenderer.addTo(map);
  const layer = L.geoJSON(data as any, {
    renderer: beamRenderer,
    interactive: false,
    style() {
      return {
        className: "runway-approach-beam",
        fill: true,
        fillColor: runwayBeamColor(theme),
        fillOpacity: 1,
        opacity: 0,
        stroke: false,
      };
    },
  } as any);
  return { layer, beamLayer: layer, beamRenderer };
};

export default function RunwayAnnotationLayer({
  runwayMap,
  surfaceMap = null,
  theme = "dark",
  zoom,
  compact = false,
  showBeams = true,
  showBadges = true,
  showCenterlines = true,
  activeRunways = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const layerRef = useRef(null);
  const surfaceRunwayMap = useMemo(
    () => buildRunwayMapFromSurfaceMap(surfaceMap, runwayMap),
    [runwayMap, surfaceMap],
  );
  const annotationRunwayMap = useMemo(
    () => surfaceRunwayMap || runwayMap,
    [surfaceRunwayMap, runwayMap],
  );
  const activeRunwaySignature = activeRunways?.signature || "none";

  useEffect(() => {
    if (!map || !annotationRunwayMap?.runways?.length) return undefined;

    const compactZoom = Boolean(compact) || isWideAirportZoom(zoom);
    const hasActiveRunways = Boolean(
      showBeams && activeRunways && activeRunways.activeEndKeys?.size > 0,
    );
    const sublayers: L.Layer[] = [];

    // Draw runway centerlines when requested OR when active-runways mode is on
    // (gives crisp active vs dimmed-standby runway distinction in daylight and
    // at wide zoom in dark mode).
    if (showCenterlines || hasActiveRunways) {
      const centerlines = buildRunwayCenterlineCollection(
        annotationRunwayMap,
        showBeams ? activeRunways : null,
      );
      const lineLayer = L.geoJSON(centerlines as any, {
        interactive: false,
        style(feature) {
          const base = runwayLineStyle(theme, compactZoom);
          const hasFilter = Boolean(feature?.properties?.hasActiveFilter);
          const isActive = feature?.properties?.active !== false;
          if (hasFilter) {
            if (isActive) {
              return {
                ...base,
                color: theme === "light" ? "#0f172a" : "#f8fafc",
                weight: compactZoom ? 2.6 : 2.8,
                opacity: theme === "light" ? 0.86 : 0.9,
                className: "runway-centerline runway-centerline--active",
                lineCap: "butt",
                lineJoin: "round",
              };
            }
            return {
              ...base,
              color: theme === "light" ? "#64748b" : "#94a3b8",
              weight: compactZoom ? 1.4 : 1.6,
              opacity: theme === "light" ? 0.22 : 0.22,
              className: "runway-centerline runway-centerline--standby",
              lineCap: "butt",
              lineJoin: "round",
            };
          }
          return {
            ...base,
            className: compactZoom
              ? "runway-centerline runway-centerline--compact"
              : "runway-centerline",
            lineCap: "butt",
            lineJoin: "round",
          };
        },
      });
      if (isLeafletLayer(lineLayer)) sublayers.push(lineLayer);
    }
    let beamLayer = null;
    let beamRenderer = null;

    if (showBeams) {
      if (hasActiveRunways) {
        // Dark mode keeps the luminous glowing approach cone ONLY on active ends
        if (theme === "dark") {
          const visualization = buildRunwayApproachVisualization(annotationRunwayMap, {
            zoom,
            theme,
            activeRunways,
          });
          const built = buildApproachLayer({
            kind: visualization.kind,
            data: visualization.data,
            map,
            theme,
          });
          if (isLeafletLayer(built.layer)) sublayers.unshift(built.layer);
          beamLayer = isLeafletLayer(built.beamLayer) ? built.beamLayer : null;
          beamRenderer = built.beamRenderer;
        }

        // Both Day and Night render graduated long-range guides, localizer
        // feather, 3/5/10 NM distance ticks, and active threshold badges.
        const { guides, tickLabels, activeBadges } = buildActiveRunwayApproachGuides(
          annotationRunwayMap,
          { zoom, activeRunways },
        );
        if (guides.features.length) {
          const guideLayer = L.geoJSON(guides as any, {
            interactive: false,
            style: (feature) => activeGuideFeatureStyle(feature, theme),
          });
          if (isLeafletLayer(guideLayer)) sublayers.push(guideLayer);
        }
        if (tickLabels.length) {
          const tickLayer = L.layerGroup(
            tickLabels.map((tick) =>
              L.marker([tick.lat, tick.lon], {
                interactive: false,
                autoPanOnFocus: false,
                keyboard: false,
                icon: distanceTickLabelIcon(tick.label, theme),
                pane: ensureAirportMapPane(map, AIRPORT_MAP_PANES.badge),
              }),
            ),
          );
          if (isLeafletLayer(tickLayer)) sublayers.push(tickLayer);
        }
        if (activeBadges.length) {
          const badgeLayer = L.layerGroup(
            activeBadges.map((badge) =>
              L.marker([badge.lat, badge.lon], {
                interactive: false,
                autoPanOnFocus: false,
                keyboard: false,
                icon: activeRunwayBadgeIcon(badge.ident, theme),
                pane: ensureAirportMapPane(map, AIRPORT_MAP_PANES.badge),
              }),
            ),
          );
          if (isLeafletLayer(badgeLayer)) sublayers.push(badgeLayer);
        }
      } else {
        // Fallback when neither traffic nor wind identifies an active runway
        const visualization = buildRunwayApproachVisualization(annotationRunwayMap, {
          zoom,
          theme,
        });
        const built = buildApproachLayer({
          kind: visualization.kind,
          data: visualization.data,
          map,
          theme,
        });
        if (isLeafletLayer(built.layer)) sublayers.unshift(built.layer);
        beamLayer = isLeafletLayer(built.beamLayer) ? built.beamLayer : null;
        beamRenderer = built.beamRenderer;
      }
    }

    if (!compactZoom && showBadges) {
      const labels = buildRunwayEndLabels(annotationRunwayMap, { zoom });
      const labelLayer = L.layerGroup(
        labels.map((label) =>
          L.marker([label.lat, label.lon], {
            interactive: false,
            autoPanOnFocus: false,
            keyboard: false,
            icon: runwayLabelIcon(label.ident, theme),
            pane: ensureAirportMapPane(map, AIRPORT_MAP_PANES.badge),
          }),
        ),
      );
      if (isLeafletLayer(labelLayer)) sublayers.push(labelLayer);
    }

    if (!sublayers.length) return undefined;

    const layer = L.layerGroup().addTo(map);
    layerRef.current = layer;

    let beamLayerAdded = false;
    const addSublayer = (sublayer: L.Layer, label: string) => {
      try {
        layer.addLayer(sublayer);
        if (sublayer === beamLayer) beamLayerAdded = true;
      } catch (error) {
        console.warn(`[RunwayAnnotationLayer] skipped ${label}`, error);
      }
    };

    sublayers.forEach((sublayer, index) => {
      addSublayer(sublayer, `sublayer-${index}`);
    });

    const removeGradients = beamLayer && beamLayerAdded
      ? createRunwayBeamGradientController({ map, beamLayer: beamLayer as any, theme })
      : () => {};

    return () => {
      removeGradients();
      layer.remove();
      beamRenderer?.remove();
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    map,
    annotationRunwayMap,
    theme,
    zoom,
    compact,
    showBeams,
    showBadges,
    showCenterlines,
    activeRunwaySignature,
  ]);

  return null;
}
