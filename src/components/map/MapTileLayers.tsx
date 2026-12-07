import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "@maplibre/maplibre-gl-leaflet";
import { useMapInstance } from "./MapContext";
import {
  shouldAttemptMapLibreTiles,
  shouldLogMapTileLayerFailure,
  shouldSuppressMapLibreTileError,
} from "@/models/airport/mapTileLayerModel";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import {
  buildLocalizedMapLibreStyle,
  buildProxiedMapLibreStyle,
  buildReadableTerrainMapLibreStyle,
  buildStandardDetailMapLibreStyle,
  shouldApplyReadableTerrain,
  shouldApplyStandardDetail,
} from "@/models/airport/mapTileLanguageModel";
import { MAP_TILE_READY_CUTOFF_MS } from "@/models/airport/mapVisualReadinessModel";
import {
  ATMOSPHERIC_HAZE_LAYER_ID,
  buildAtmosphericHazeOpacityExpression,
  withAtmosphericHazeLayer,
} from "@/models/airport/atmosphericHazeModel";
import {
  SUN_LIGHT_LAYER_ID,
  TERRAIN_HILLSHADE_DETAIL_LAYER_ID,
  TERRAIN_HILLSHADE_LAYER_ID,
  resolveTerrainAtmosphericShading,
  type SunLightTint,
} from "@/models/airport/sunLightModel";
import type { SunPosition } from "@/models/airport/sunPositionModel";
import {
  advanceHighwayParticle,
  extractHighwayPolylinesFromFeatures,
  isHighwayMotorwayLayer,
  particleSpawnFade,
  samplePolylinePose,
  spawnHighwayParticles,
  type HighwayLightParticle,
  type HighwayPolyline,
} from "@/models/airport/nightHighwayTrafficModel";

const MAP_STYLE_THEME_REVISION = "aerial-night-v26";
const MAP_TILE_REBUILD_AFTER_HIDDEN_MS = 15_000;

export default function MapTileLayers({
  theme = "dark",
  locale = "en",
  labelLevel = "all",
  baseLayer = "terrain",
  selectionActive = false,
  atmosphericHaze = true,
  hazeDensity = 1,
  sunTint = null,
  sunLight = null,
  onReadinessChange = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const layerRef = useRef(null);
  const selectionActiveRef = useRef(selectionActive);
  const atmosphericHazeRef = useRef(atmosphericHaze);
  const hazeDensityRef = useRef(hazeDensity);
  const sunTintRef = useRef<SunLightTint | null>(sunTint);
  const sunLightRef = useRef<SunPosition | null>(sunLight);
  const hiddenSinceRef = useRef(0);
  const [resumeRevision, setResumeRevision] = useState(0);

  useEffect(() => {
    selectionActiveRef.current = selectionActive;
  }, [selectionActive]);

  useEffect(() => {
    if (!hasTilePane(map)) {
      onReadinessChange?.({ ready: true, reason: "no-tile-pane" });
      return undefined;
    }
    if (
      !shouldAttemptMapLibreTiles({
        userAgent: navigator.userAgent,
        webGlAvailable: hasWebGlContext(),
      })
    ) {
      onReadinessChange?.({ ready: true, reason: "webgl-unavailable" });
      return undefined;
    }
    const abort = new AbortController();
    let cancelled = false;
    let cleanupReadinessWatcher: (() => void) | null = null;
    let cleanupDarkRoadShields: (() => void) | null = null;
    let cleanupNightTrafficLights: (() => void) | null = null;
    onReadinessChange?.({ ready: false, reason: "loading" });

    loadLocalizedMapStyle({
      theme,
      locale,
      labelLevel,
      baseLayer,
      signal: abort.signal,
    })
      .then((localizedStyle) => {
        const style = withAtmosphericHazeLayer(localizedStyle, {
          theme,
          enabled: atmosphericHazeRef.current,
          density: hazeDensityRef.current,
          sunTint: sunTintRef.current ?? undefined,
        });
        if (cancelled || !hasTilePane(map)) return;
        removeLayer(layerRef.current, map);
        let nextLayer = null;
        try {
          nextLayer = L.maplibreGL({
            style,
            interactive: false,
            attributionControl: false,
            className: "atc-maplibre-base",
          } as any);
          guardMapLibreLayerLifecycle(nextLayer);
          nextLayer.addTo(map);
          attachMapLibreErrorHandler(nextLayer);
          layerRef.current = nextLayer;
          layerRef.current.getContainer()?.classList.add("atc-tile-base");
          const maplibreMap = nextLayer.getMaplibreMap?.();
          cleanupDarkRoadShields = attachDarkRoadShieldImages(
            maplibreMap,
            theme,
          );
          cleanupNightTrafficLights = attachNightHighwayTrafficCanvas(
            map,
            maplibreMap,
            theme,
          );
          if (
            maplibreMap &&
            typeof maplibreMap.setMaxTileCacheSize === "function"
          ) {
            maplibreMap.setMaxTileCacheSize(512);
          }
          cleanupReadinessWatcher = watchMapLibreReadiness(maplibreMap, {
            isCancelled: () => cancelled,
            onReady: (reason) => onReadinessChange?.({ ready: true, reason }),
          });
          setSelectionOpacity(
            layerRef.current,
            theme,
            selectionActiveRef.current,
          );
          applyTerrainAtmosphericShading(
            layerRef.current,
            sunLightRef.current,
            theme,
          );
        } catch (error) {
          removeLayer(nextLayer, map);
          layerRef.current = null;
          onReadinessChange?.({ ready: true, reason: "init-failed" });
          if (shouldLogMapTileLayerFailure(error)) {
            console.error("[airport-map] failed to initialize map tiles", error);
          }
        }
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        onReadinessChange?.({ ready: true, reason: "style-failed" });
        console.error("[airport-map] failed to load localized map tiles", error);
      });

    return () => {
      cancelled = true;
      abort.abort();
      cleanupReadinessWatcher?.();
      cleanupDarkRoadShields?.();
      cleanupNightTrafficLights?.();
      removeLayer(layerRef.current, map);
      layerRef.current = null;
    };
  }, [map, theme, locale, labelLevel, baseLayer, onReadinessChange, resumeRevision]);

  useEffect(() => {
    setSelectionOpacity(layerRef.current, theme, selectionActive);
  }, [selectionActive, theme]);

  useEffect(() => {
    atmosphericHazeRef.current = atmosphericHaze;
    applyToStyleLayer(layerRef.current, ATMOSPHERIC_HAZE_LAYER_ID, (maplibreMap) =>
      maplibreMap.setLayoutProperty(
        ATMOSPHERIC_HAZE_LAYER_ID,
        "visibility",
        atmosphericHaze ? "visible" : "none",
      ),
    );
  }, [atmosphericHaze]);

  useEffect(() => {
    if (hazeDensityRef.current === hazeDensity) return;
    hazeDensityRef.current = hazeDensity;
    applyToStyleLayer(layerRef.current, ATMOSPHERIC_HAZE_LAYER_ID, (maplibreMap) =>
      maplibreMap.setPaintProperty(
        ATMOSPHERIC_HAZE_LAYER_ID,
        "background-opacity",
        buildAtmosphericHazeOpacityExpression(theme, hazeDensity),
      ),
    );
  }, [hazeDensity, theme]);

  useEffect(() => {
    if (sunTintRef.current === sunTint) return;
    sunTintRef.current = sunTint;
    if (!sunTint) return;
    applyToStyleLayer(layerRef.current, SUN_LIGHT_LAYER_ID, (maplibreMap) => {
      maplibreMap.setPaintProperty(SUN_LIGHT_LAYER_ID, "background-color", sunTint.color);
      maplibreMap.setPaintProperty(SUN_LIGHT_LAYER_ID, "background-opacity", sunTint.opacity);
      maplibreMap.setLayoutProperty(
        SUN_LIGHT_LAYER_ID,
        "visibility",
        sunTint.opacity > 0 ? "visible" : "none",
      );
    });
  }, [sunTint]);

  useEffect(() => {
    sunLightRef.current = sunLight;
    applyTerrainAtmosphericShading(layerRef.current, sunLight, theme);
  }, [sunLight, theme]);

  useEffect(() => {
    const refreshCurrentLayer = () => {
      map?.invalidateSize?.();
      const maplibreMap = layerRef.current?.getMaplibreMap?.();
      maplibreMap?.resize?.();
      maplibreMap?.triggerRepaint?.();
    };
    const rememberHidden = () => {
      hiddenSinceRef.current = Date.now();
    };
    const handleVisible = (forceRebuild = false) => {
      const hiddenSince = hiddenSinceRef.current;
      hiddenSinceRef.current = 0;
      refreshCurrentLayer();
      if (
        forceRebuild ||
        (hiddenSince > 0 &&
          Date.now() - hiddenSince >= MAP_TILE_REBUILD_AFTER_HIDDEN_MS)
      ) {
        setResumeRevision((value) => value + 1);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        rememberHidden();
        return;
      }
      handleVisible(false);
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      handleVisible(Boolean(event.persisted));
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", rememberHidden);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("focus", refreshCurrentLayer);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", rememberHidden);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("focus", refreshCurrentLayer);
    };
  }, [map]);

  return null;
}

const DARK_ROAD_SHIELD_IMAGE_PATTERN =
  /^adsbao-dark-(road|us-interstate|us-highway|us-state)_(\d)$/;
const DARK_ROAD_SHIELD_PIXEL_RATIO = 2;

function attachDarkRoadShieldImages(maplibreMap: any, theme: string) {
  if (
    theme !== "dark" ||
    !maplibreMap ||
    typeof maplibreMap.on !== "function" ||
    typeof maplibreMap.addImage !== "function"
  ) {
    return () => {};
  }

  const handleMissingImage = ({ id }: { id?: string } = {}) => {
    const match = String(id || "").match(DARK_ROAD_SHIELD_IMAGE_PATTERN);
    if (!match || maplibreMap.hasImage?.(id)) return;
    const image = createDarkRoadShieldImage({
      kind: match[1],
      refLength: Number(match[2]),
    });
    if (!image) return;
    maplibreMap.addImage(id, image, {
      pixelRatio: DARK_ROAD_SHIELD_PIXEL_RATIO,
    });
  };

  maplibreMap.on("styleimagemissing", handleMissingImage);
  return () => maplibreMap.off?.("styleimagemissing", handleMissingImage);
}

function createDarkRoadShieldImage({
  kind,
  refLength,
}: {
  kind: string;
  refLength: number;
}) {
  if (typeof document === "undefined") return null;
  const isRouteShield = kind === "us-interstate" || kind === "us-highway";
  const cssHeight = isRouteShield ? 17 : 14;
  const cssWidth = resolveDarkRoadShieldWidth(kind, refLength);
  const canvas = document.createElement("canvas");
  canvas.width = cssWidth * DARK_ROAD_SHIELD_PIXEL_RATIO;
  canvas.height = cssHeight * DARK_ROAD_SHIELD_PIXEL_RATIO;
  const context = canvas.getContext("2d");
  if (!context) return null;

  context.scale(DARK_ROAD_SHIELD_PIXEL_RATIO, DARK_ROAD_SHIELD_PIXEL_RATIO);
  context.fillStyle = "#161618";
  context.strokeStyle = "rgba(228, 228, 231, 0.72)";
  context.lineWidth = 1;
  if (isRouteShield) {
    drawDarkRouteShield(context, cssWidth, cssHeight);
  } else {
    drawDarkRoadBadge(context, cssWidth, cssHeight);
  }
  context.fill();
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function resolveDarkRoadShieldWidth(kind: string, refLength: number) {
  const safeLength = Math.max(1, Math.min(6, refLength || 1));
  if (kind === "us-interstate" || kind === "us-highway") {
    return safeLength <= 2 ? 17 : 17 + (safeLength - 2) * 5;
  }
  return 9 + safeLength * 5.5;
}

function drawDarkRouteShield(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  context.beginPath();
  context.moveTo(1.5, 3.5);
  context.quadraticCurveTo(width / 2, 0.5, width - 1.5, 3.5);
  context.lineTo(width - 2.5, height * 0.58);
  context.quadraticCurveTo(width - 3, height - 2, width / 2, height - 0.8);
  context.quadraticCurveTo(3, height - 2, 2.5, height * 0.58);
  context.closePath();
}

function drawDarkRoadBadge(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const radius = 3;
  context.beginPath();
  context.roundRect(0.7, 0.7, width - 1.4, height - 1.4, radius);
}

async function loadLocalizedMapStyle({
  theme,
  locale,
  labelLevel,
  baseLayer,
  signal,
}: Record<string, any>) {
  const params = new URLSearchParams({
    locale,
    labels: labelLevel === "off" ? "0" : "1",
    v: MAP_STYLE_THEME_REVISION,
  });
  if (baseLayer) params.set("baseLayer", baseLayer);
  const upstreamStyle = await requestJson(`/api/proxy/map-style/${theme}?${params}`, { signal });
  const proxiedStyle = buildProxiedMapLibreStyle(upstreamStyle);
  const themedStyle = resolveClientMapStyle({
    style: proxiedStyle,
    theme,
    baseLayer,
  });
  return buildLocalizedMapLibreStyle(themedStyle, {
    locale,
    labelLevel,
    theme,
  });
}

async function requestJson(url: string, { signal }: Record<string, any> = {}) {
  if (typeof fetch === "function") {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      throw new Error(`OpenFreeMap style request failed: ${response.status}`);
    }
    return response.json();
  }

  return requestJsonWithXhr(url, { signal });
}

function resolveClientMapStyle({
  style,
  theme,
  baseLayer,
}: {
  style: Record<string, any>;
  theme: string;
  baseLayer?: string;
}) {
  if (shouldApplyReadableTerrain(baseLayer)) {
    return buildReadableTerrainMapLibreStyle(style, { theme });
  }
  if (shouldApplyStandardDetail(baseLayer)) {
    return buildStandardDetailMapLibreStyle(style, { theme });
  }
  return style;
}

function requestJsonWithXhr(url: string, { signal }: Record<string, any> = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "json";
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`OpenFreeMap style request failed: ${xhr.status}`));
        return;
      }
      resolve(xhr.response || JSON.parse(xhr.responseText));
    };
    xhr.onerror = () => {
      reject(new Error("OpenFreeMap style request failed"));
    };
    xhr.onabort = () => {
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send();
  });
}

function hasTilePane(map: any) {
  if (!map || typeof map.getContainer !== "function") return false;
  const container = map.getContainer();
  return Boolean(container?.isConnected && map._panes?.tilePane);
}

function removeLayer(layer: any, map: any) {
  if (!layer || !map || typeof layer.removeFrom !== "function") return;
  if (!map._panes) return;
  try {
    layer.removeFrom(map);
  } catch (error) {
    if (shouldLogMapTileLayerFailure(error)) {
      console.error("[airport-map] failed to remove map tiles", error);
    }
  }
}

function setSelectionOpacity(layer, theme, selectionActive) {
  const container = layer?.getContainer?.();
  if (!container) return;
  if (selectionActive) {
    container.style.opacity = isLightMapTheme(theme) ? "0.92" : "0.88";
    return;
  }
  container.style.opacity = "1";
}

function applyToStyleLayer(layer, layerId: string, apply: (maplibreMap: any) => void) {
  const maplibreMap = layer?.getMaplibreMap?.();
  if (!maplibreMap) return;
  const run = () => {
    if (maplibreMap.getLayer?.(layerId)) apply(maplibreMap);
  };
  if (maplibreMap.getLayer?.(layerId)) {
    run();
    return;
  }
  maplibreMap.once?.("style.load", run);
}

function applyTerrainAtmosphericShading(
  layer: any,
  sunLight: SunPosition | null,
  theme: string,
) {
  const shading = resolveTerrainAtmosphericShading(sunLight, theme);
  if (!shading) return;

  applyToStyleLayer(layer, TERRAIN_HILLSHADE_LAYER_ID, (maplibreMap) => {
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-illumination-anchor", "map");
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-illumination-direction", shading.direction);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-exaggeration", shading.exaggeration);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-shadow-color", shading.shadowColor);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-highlight-color", shading.highlightColor);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_LAYER_ID, "hillshade-accent-color", shading.accentColor);
  });

  applyToStyleLayer(layer, TERRAIN_HILLSHADE_DETAIL_LAYER_ID, (maplibreMap) => {
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-illumination-anchor", "map");
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-illumination-direction", shading.detailDirection);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-exaggeration", shading.exaggeration);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-shadow-color", shading.detailShadowColor);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-highlight-color", shading.detailHighlightColor);
    maplibreMap.setPaintProperty(TERRAIN_HILLSHADE_DETAIL_LAYER_ID, "hillshade-accent-color", shading.detailAccentColor);
  });
}

function guardMapLibreLayerLifecycle(layer: any) {
  if (!layer) return;
  const guardMethod = (name: string) => {
    const original = layer[name];
    if (typeof original !== "function") return;
    layer[name] = function guardedMapLibreHandler(...args) {
      if (!this?._map || !this?._glMap) return undefined;
      return original.apply(this, args);
    };
  };

  guardMethod("_pinchZoom");
  guardMethod("_animateZoom");
  guardMethod("_zoomStart");
  guardMethod("_zoomEnd");
  guardMethod("_transitionEnd");
  guardMethod("_update");
  if (typeof layer._throttledUpdate === "function") {
    const originalThrottledUpdate = layer._throttledUpdate;
    layer._throttledUpdate = function guardedMapLibreThrottledUpdate(...args) {
      if (!this?._map || !this?._glMap) return undefined;
      return originalThrottledUpdate.apply(this, args);
    };
  }
}

function attachMapLibreErrorHandler(layer: any) {
  const maplibreMap = layer?.getMaplibreMap?.();
  if (!maplibreMap || typeof maplibreMap.on !== "function") return;

  maplibreMap.on("error", (event) => {
    if (shouldSuppressMapLibreTileError(event)) return;
    console.error("[airport-map] map tile error", event?.error || event);
  });
}

function watchMapLibreReadiness(
  maplibreMap: any,
  {
    isCancelled,
    onReady,
  }: {
    isCancelled?: () => boolean;
    onReady?: (reason: string) => void;
  } = {},
) {
  if (!maplibreMap || typeof onReady !== "function") {
    onReady?.("unavailable");
    return () => {};
  }

  let settled = false;
  const cleanupFns: Array<() => void> = [];
  const markReady = (reason: string) => {
    if (settled || isCancelled?.()) return;
    settled = true;
    cleanupFns.forEach((cleanup) => cleanup());
    onReady(reason);
  };
  const on = (eventName: string, reason: string) => {
    if (typeof maplibreMap.once !== "function") return;
    const handler = () => markReady(reason);
    maplibreMap.once(eventName, handler);
    if (typeof maplibreMap.off === "function") {
      cleanupFns.push(() => maplibreMap.off(eventName, handler));
    }
  };

  on("idle", "idle");
  on("load", "load");

  const timeout = window.setTimeout(
    () => markReady("cutoff"),
    MAP_TILE_READY_CUTOFF_MS,
  );
  cleanupFns.push(() => window.clearTimeout(timeout));

  if (typeof maplibreMap.loaded === "function" && maplibreMap.loaded()) {
    window.setTimeout(() => markReady("already-loaded"), 0);
  }

  return () => {
    settled = true;
    cleanupFns.forEach((cleanup) => cleanup());
  };
}

function hasWebGlContext() {
  const canvas = document.createElement("canvas");
  const context =
    canvas.getContext("webgl2") ||
    canvas.getContext("webgl") ||
    canvas.getContext("experimental-webgl");
  return Boolean(context);
}

const NIGHT_TRAFFIC_FRAME_MS = 33; // ~30 fps cap — < 0.15 ms/frame on standalone 2D canvas

function createDirectionalCarLightSprite(kind: "head" | "tail") {
  // 48×24 offscreen sprite oriented along +X (direction of travel).
  // Lamp origin sits at (14, 12): headlights throw a soft forward warm cone (+X),
  // taillights cast a soft trailing ruby-amber glow (-X).
  const w = 48;
  const h = 24;
  const sprite = document.createElement("canvas");
  sprite.width = w;
  sprite.height = h;
  const ctx = sprite.getContext("2d");
  if (!ctx) return sprite;

  const cy = h / 2;

  if (kind === "head") {
    const ox = 14;
    // 1. Soft forward-throwing conical warm-yellow headlight beam (+X)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, cy - 1.4);
    ctx.lineTo(w - 2, cy - 8.5);
    ctx.quadraticCurveTo(w, cy, w - 2, cy + 8.5);
    ctx.lineTo(ox, cy + 1.4);
    ctx.closePath();
    const beamGrad = ctx.createLinearGradient(ox, cy, w - 2, cy);
    beamGrad.addColorStop(0, "rgba(255, 206, 74, 0.62)");
    beamGrad.addColorStop(0.35, "rgba(255, 182, 46, 0.30)");
    beamGrad.addColorStop(0.75, "rgba(245, 148, 24, 0.10)");
    beamGrad.addColorStop(1, "rgba(235, 132, 16, 0)");
    ctx.fillStyle = beamGrad;
    ctx.fill();
    ctx.restore();

    // 2. Soft radial warm-amber bloom around the lamp source
    const haloGrad = ctx.createRadialGradient(ox + 1.5, cy, 0.5, ox + 1.5, cy, 8.5);
    haloGrad.addColorStop(0, "rgba(255, 220, 108, 0.94)");
    haloGrad.addColorStop(0.28, "rgba(255, 188, 52, 0.46)");
    haloGrad.addColorStop(0.65, "rgba(245, 146, 22, 0.12)");
    haloGrad.addColorStop(1, "rgba(235, 132, 16, 0)");
    ctx.fillStyle = haloGrad;
    ctx.fillRect(0, 0, w, h);
  } else {
    const ox = 34;
    // 1. Soft trailing ruby-red taillight wash (-X)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, cy - 1.3);
    ctx.lineTo(4, cy - 7.0);
    ctx.quadraticCurveTo(1, cy, 4, cy + 7.0);
    ctx.lineTo(ox, cy + 1.3);
    ctx.closePath();
    const trailGrad = ctx.createLinearGradient(ox, cy, 4, cy);
    trailGrad.addColorStop(0, "rgba(255, 92, 52, 0.52)");
    trailGrad.addColorStop(0.4, "rgba(255, 64, 38, 0.22)");
    trailGrad.addColorStop(0.8, "rgba(225, 42, 26, 0.06)");
    trailGrad.addColorStop(1, "rgba(220, 36, 22, 0)");
    ctx.fillStyle = trailGrad;
    ctx.fill();
    ctx.restore();

    // 2. Tight crimson-amber lamp core
    const haloGrad = ctx.createRadialGradient(ox - 1.2, cy, 0.5, ox - 1.2, cy, 7.5);
    haloGrad.addColorStop(0, "rgba(255, 148, 108, 0.90)");
    haloGrad.addColorStop(0.3, "rgba(255, 76, 46, 0.40)");
    haloGrad.addColorStop(0.7, "rgba(225, 42, 26, 0.09)");
    haloGrad.addColorStop(1, "rgba(220, 36, 22, 0)");
    ctx.fillStyle = haloGrad;
    ctx.fillRect(0, 0, w, h);
  }

  return sprite;
}

function attachNightHighwayTrafficCanvas(map: any, maplibreMap: any, theme: string) {
  if (
    theme !== "dark" ||
    !map ||
    !maplibreMap ||
    typeof map.latLngToContainerPoint !== "function" ||
    typeof maplibreMap.queryRenderedFeatures !== "function" ||
    typeof window === "undefined"
  ) {
    return null;
  }

  if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
    return null;
  }

  const container = map.getContainer?.();
  if (!container) return null;

  const canvas = document.createElement("canvas");
  canvas.className = "adsbao-night-highway-traffic";
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.pointerEvents = "none";
  // Above tilePane (200), below overlayPane (400), runways, and aircraft
  canvas.style.zIndex = "250";
  canvas.style.opacity = "0";
  canvas.style.transition = "opacity 240ms ease";
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return null;
  }

  const headSprite = createDirectionalCarLightSprite("head");
  const tailSprite = createDirectionalCarLightSprite("tail");

  let polylines: HighwayPolyline[] = [];
  let particles: HighwayLightParticle[] = [];
  let isInteracting = false;
  let stopped = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let rebuildTimer = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const syncCanvasSize = () => {
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
  };

  const clearCanvas = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const rebuildTraffic = () => {
    if (stopped || isInteracting) return;
    syncCanvasSize();
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 11;
    if (zoom < 9) {
      polylines = [];
      particles = [];
      clearCanvas();
      return;
    }
    try {
      const styleLayers = maplibreMap.getStyle?.()?.layers || [];
      const motorwayLayerIds = styleLayers
        .filter((layer: any) => isHighwayMotorwayLayer(layer))
        .map((layer: any) => layer.id);
      if (!motorwayLayerIds.length) return;

      const features = maplibreMap.queryRenderedFeatures(undefined, {
        layers: motorwayLayerIds,
      });
      // Project via Leaflet's latLngToContainerPoint so screen coordinates match
      // the exact container pixel position of the rendered road network (1:1).
      polylines = extractHighwayPolylinesFromFeatures(features || [], ([lng, lat]) => {
        const pt = map.latLngToContainerPoint([lat, lng]);
        return { x: pt.x, y: pt.y };
      });
      particles = spawnHighwayParticles(polylines, zoom);
      canvas.style.opacity = particles.length > 0 ? "1" : "0";
    } catch {
      polylines = [];
      particles = [];
      canvas.style.opacity = "0";
    }
  };

  const scheduleRebuild = (delayMs = 180) => {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(rebuildTraffic, delayMs);
  };

  const handleMoveStart = () => {
    isInteracting = true;
    canvas.style.opacity = "0";
  };

  const handleMoveEnd = () => {
    isInteracting = false;
    clearCanvas();
    scheduleRebuild(160);
  };

  const handleIdle = () => {
    if (!isInteracting && particles.length === 0) {
      scheduleRebuild(80);
    }
  };

  const renderLoop = (nowMs: number) => {
    if (stopped) return;
    rafId = window.requestAnimationFrame(renderLoop);

    if (
      isInteracting ||
      document.visibilityState === "hidden" ||
      particles.length === 0
    ) {
      lastFrameMs = nowMs;
      return;
    }

    const elapsedMs = nowMs - lastFrameMs;
    if (elapsedMs < NIGHT_TRAFFIC_FRAME_MS) return;
    const dtSec = Math.min(0.12, Math.max(0.001, elapsedMs / 1000));
    lastFrameMs = nowMs;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    ctx.globalCompositeOperation = "lighter";

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const poly = polylines[p.polyIndex];
      if (!poly) continue;
      advanceHighwayParticle(p, poly.totalLen, dtSec);
      const pose = samplePolylinePose(poly, p.distancePx);
      const alpha = p.alpha * pose.edgeFade * particleSpawnFade(p);
      if (alpha <= 0.015) continue;

      // Orient sprite along actual travel direction along the highway
      const travelDx = pose.dx * p.direction;
      const travelDy = pose.dy * p.direction;
      const angle = Math.atan2(travelDy, travelDx);
      const drawW = p.streakLenPx;
      const drawH = p.widthPx;
      // Align sprite's lamp origin (14/48 for head, 34/48 for tail) directly on the road centerline
      const anchorX = p.kind === "head" ? -drawW * (14 / 48) : -drawW * (34 / 48);

      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(angle);
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        p.kind === "head" ? headSprite : tailSprite,
        anchorX,
        -drawH * 0.5,
        drawW,
        drawH,
      );
      ctx.restore();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  map.on?.("movestart", handleMoveStart);
  map.on?.("zoomstart", handleMoveStart);
  map.on?.("moveend", handleMoveEnd);
  map.on?.("zoomend", handleMoveEnd);
  map.on?.("resize", handleMoveEnd);
  maplibreMap.on?.("idle", handleIdle);

  scheduleRebuild(400);
  rafId = window.requestAnimationFrame(renderLoop);

  return () => {
    stopped = true;
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(rebuildTimer);
    map.off?.("movestart", handleMoveStart);
    map.off?.("zoomstart", handleMoveStart);
    map.off?.("moveend", handleMoveEnd);
    map.off?.("zoomend", handleMoveEnd);
    map.off?.("resize", handleMoveEnd);
    maplibreMap.off?.("idle", handleIdle);
    canvas.remove();
  };
}
