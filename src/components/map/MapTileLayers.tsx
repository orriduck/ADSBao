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
  type SunLightTint,
} from "@/models/airport/sunLightModel";
import {
  advanceHighwayParticle,
  extractHighwayPolylinesFromFeatures,
  isHighwayMotorwayLayer,
  samplePolylinePosition,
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
  onReadinessChange = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const layerRef = useRef(null);
  const selectionActiveRef = useRef(selectionActive);
  const atmosphericHazeRef = useRef(atmosphericHaze);
  const hazeDensityRef = useRef(hazeDensity);
  const sunTintRef = useRef<SunLightTint | null>(sunTint);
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

function createTrafficLightSprite(innerColor: string, outerColor: string) {
  const size = 16;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext("2d");
  if (!ctx) return sprite;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0.5, half, half, half);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.35, outerColor);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return sprite;
}

function attachNightHighwayTrafficCanvas(map: any, maplibreMap: any, theme: string) {
  if (
    theme !== "dark" ||
    !map ||
    !maplibreMap ||
    typeof maplibreMap.queryRenderedFeatures !== "function" ||
    typeof maplibreMap.project !== "function" ||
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
  container.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return null;
  }

  const headSprite = createTrafficLightSprite("rgba(255, 248, 224, 0.95)", "rgba(255, 226, 155, 0.32)");
  const tailSprite = createTrafficLightSprite("rgba(255, 118, 72, 0.92)", "rgba(255, 68, 42, 0.28)");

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
      polylines = extractHighwayPolylinesFromFeatures(features || [], (lngLat) => {
        const pt = maplibreMap.project(lngLat);
        return { x: pt.x, y: pt.y };
      });
      particles = spawnHighwayParticles(polylines, zoom);
    } catch {
      polylines = [];
      particles = [];
    }
  };

  const scheduleRebuild = (delayMs = 180) => {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(rebuildTraffic, delayMs);
  };

  const handleMoveStart = () => {
    isInteracting = true;
    clearCanvas();
  };

  const handleMoveEnd = () => {
    isInteracting = false;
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
      const pos = samplePolylinePosition(poly, p.distancePx, p.laneOffsetPx);
      const diameter = p.sizePx * 5.2;
      const radius = diameter * 0.5;
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(
        p.kind === "head" ? headSprite : tailSprite,
        pos.x - radius,
        pos.y - radius,
        diameter,
        diameter,
      );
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
