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
import { attachDarkRoadShieldImages } from "./controllers/darkRoadShieldsController";
import { attachNightHighwayTrafficCanvas } from "./controllers/nightHighwayTrafficController";
import {
  createLightTerrainCastShadowController,
  shouldEnableLightTerrainCastShadows,
  type TerrainCastShadowHandle,
} from "./controllers/terrainCastShadowController";
import {
  attachVolumetricAtmosphereCanvas,
  type VolumetricAtmosphereHandle,
} from "./controllers/volumetricAtmosphereController";
import {
  resolveVolumetricAtmosphereState,
  type VolumetricAtmosphereState,
} from "@/models/airport/volumetricAtmosphereModel";

const MAP_STYLE_THEME_REVISION = "aerial-night-v29";
const MAP_TILE_REBUILD_AFTER_HIDDEN_MS = 15_000;

export default function MapTileLayers({
  theme = "dark",
  locale = "en",
  labelLevel = "all",
  baseLayer = "terrain",
  selectionActive = false,
  atmosphericHaze = true,
  hazeDensity = 1,
  volumetricAtmosphere = null,
  sunTint = null,
  sunLight = null,
  onReadinessChange = null,
}: Record<string, any>) {
  const map = useMapInstance();
  const layerRef = useRef<any>(null);
  const layerResumeRevisionRef = useRef<number>(-1);
  const volumetricHandleRef = useRef<VolumetricAtmosphereHandle | null>(null);
  const terrainShadowHandleRef = useRef<TerrainCastShadowHandle | null>(null);
  const selectionActiveRef = useRef(selectionActive);
  const atmosphericHazeRef = useRef(atmosphericHaze);
  const hazeDensityRef = useRef(hazeDensity);
  const volumetricAtmosphereRef = useRef<VolumetricAtmosphereState>(
    volumetricAtmosphere || resolveVolumetricAtmosphereState({ theme, sunLight }),
  );
  const sunTintRef = useRef<SunLightTint | null>(sunTint);
  const sunLightRef = useRef<SunPosition | null>(sunLight);
  const hiddenSinceRef = useRef(0);
  const [resumeRevision, setResumeRevision] = useState(0);

  useEffect(() => {
    selectionActiveRef.current = selectionActive;
  }, [selectionActive]);

  // Mount the volumetric clouds/fog WebGL overlay ONCE per map instance so
  // Light <-> Dark theme switches update u_isLight in <0.01ms instead of
  // tearing down and recompiling a WebGL shader context on every toggle.
  useEffect(() => {
    if (!hasTilePane(map)) return undefined;
    if (
      !shouldAttemptMapLibreTiles({
        userAgent: navigator.userAgent,
        webGlAvailable: hasWebGlContext(),
      })
    ) {
      return undefined;
    }
    const handle = attachVolumetricAtmosphereCanvas(
      map,
      volumetricAtmosphereRef.current,
      Boolean(atmosphericHazeRef.current),
    );
    volumetricHandleRef.current = handle;
    const shadowHandle = createLightTerrainCastShadowController(
      map,
      shouldEnableLightTerrainCastShadows(theme, baseLayer),
      sunLightRef,
    );
    terrainShadowHandleRef.current = shadowHandle;
    return () => {
      handle?.cleanup();
      if (volumetricHandleRef.current === handle) {
        volumetricHandleRef.current = null;
      }
      shadowHandle?.cleanup();
      if (terrainShadowHandleRef.current === shadowHandle) {
        terrainShadowHandleRef.current = null;
      }
    };
    // Mount once per map instance; theme & baseLayer updates toggle visibility
    // without recreating or compiling WebGL contexts on theme switches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);

  useEffect(() => {
    terrainShadowHandleRef.current?.setEnabled(
      shouldEnableLightTerrainCastShadows(theme, baseLayer),
    );
  }, [theme, baseLayer]);

  // Ensure the active MapLibre layer is cleanly torn down when the map
  // instance itself unmounts.
  useEffect(() => {
    return () => {
      removeLayer(layerRef.current, map);
      layerRef.current = null;
      layerResumeRevisionRef.current = -1;
    };
  }, [map]);

  // Pre-warm the opposite theme's style JSON in idle time so Light <-> Dark
  // toggles hit an in-memory localized style with 0ms network latency.
  useEffect(() => {
    if (!hasTilePane(map)) return undefined;
    const oppositeTheme = theme === "light" ? "dark" : "light";
    let timer = 0;
    let idleId: number | null = null;
    const warm = () => {
      void loadLocalizedMapStyle({
        theme: oppositeTheme,
        locale,
        labelLevel,
        baseLayer,
      }).catch(() => {});
    };
    timer = window.setTimeout(() => {
      if (typeof (window as any).requestIdleCallback === "function") {
        idleId = (window as any).requestIdleCallback(warm, { timeout: 2000 });
      } else {
        warm();
      }
    }, 1200);
    return () => {
      window.clearTimeout(timer);
      if (idleId != null && typeof (window as any).cancelIdleCallback === "function") {
        (window as any).cancelIdleCallback(idleId);
      }
    };
  }, [map, theme, locale, labelLevel, baseLayer]);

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
    let cancelled = false;
    let cleanupReadinessWatcher: (() => void) | null = null;
    let cleanupDarkRoadShields: (() => void) | null = null;
    let cleanupNightTrafficLights: (() => void) | null = null;
    let cleanupStyleDataListener: (() => void) | null = null;

    const existingLayer = layerRef.current;
    const existingMapLibre = existingLayer?.getMaplibreMap?.();
    const canReuseLayer =
      Boolean(existingLayer) &&
      Boolean(existingMapLibre) &&
      typeof existingMapLibre.setStyle === "function" &&
      layerResumeRevisionRef.current === resumeRevision;

    if (!canReuseLayer) {
      onReadinessChange?.({ ready: false, reason: "loading" });
    }

    loadLocalizedMapStyle({
      theme,
      locale,
      labelLevel,
      baseLayer,
    })
      .then((localizedStyle) => {
        const style = withAtmosphericHazeLayer(localizedStyle, {
          theme,
          enabled: atmosphericHazeRef.current,
          density: hazeDensityRef.current,
          sunTint: sunTintRef.current ?? undefined,
        });
        if (cancelled || !hasTilePane(map)) return;

        const attachOverlays = (activeMaplibre: any) => {
          cleanupNightTrafficLights = attachNightHighwayTrafficCanvas(
            map,
            activeMaplibre,
            theme,
          );
        };

        // Fast path: reuse the existing MapLibre GL WebGL2 context, worker pool,
        // and decoded vector/DEM tile caches in-place via setStyle({ diff: true }).
        // Eliminates the WebGL2 context creation & shader recompilation freeze on
        // Light <-> Dark theme toggles on both desktop and mobile Safari.
        if (
          canReuseLayer &&
          layerRef.current === existingLayer &&
          existingLayer?.getMaplibreMap?.() === existingMapLibre
        ) {
          try {
            cleanupDarkRoadShields = attachDarkRoadShieldImages(
              existingMapLibre,
              theme,
            );
            try {
              existingMapLibre.setStyle(style, { diff: true });
            } catch {
              existingMapLibre.setStyle(style, { diff: false });
            }
            const syncPostStyle = () => {
              if (cancelled) return;
              applyTerrainAtmosphericShading(
                existingLayer,
                sunLightRef.current,
                theme,
              );
              setSelectionOpacity(
                existingLayer,
                theme,
                selectionActiveRef.current,
              );
            };
            syncPostStyle();
            if (typeof existingMapLibre.once === "function") {
              existingMapLibre.once("styledata", syncPostStyle);
              cleanupStyleDataListener = () =>
                existingMapLibre.off?.("styledata", syncPostStyle);
            }
            existingMapLibre.triggerRepaint?.();
            attachOverlays(existingMapLibre);
            onReadinessChange?.({ ready: true, reason: "style-updated" });
            return;
          } catch (error) {
            if (shouldLogMapTileLayerFailure(error)) {
              console.warn(
                "[airport-map] in-place setStyle failed, rebuilding layer",
                error,
              );
            }
          }
        }

        // Cold start or post-background resume: tear down stale layer if any
        // and create a single MapLibre GL layer for this map instance.
        if (layerRef.current) {
          removeLayer(layerRef.current, map);
          layerRef.current = null;
        }

        let nextLayer: any = null;
        try {
          nextLayer = L.maplibreGL({
            style,
            interactive: false,
            attributionControl: false,
            className: "atc-maplibre-base",
            // Trim MapLibre overscan from default 10% (1.44x fragment area) to
            // 4% (1.17x): ~19% less GPU fragment shading every zoom/pan frame
            // while still preserving smooth drag overscan with zero edge flash.
            padding: 0.04,
            // Cap MapLibre backing buffer at 2x Retina DPR: saves ~55% WebGL
            // fragment shading cost on 3x iPhones with zero visible sharpness loss.
            pixelRatio:
              typeof window !== "undefined"
                ? Math.min(window.devicePixelRatio || 1, 2)
                : 1,
          } as any);
          guardMapLibreLayerLifecycle(nextLayer);
          nextLayer.addTo(map);
          attachMapLibreErrorHandler(nextLayer);
          layerRef.current = nextLayer;
          layerResumeRevisionRef.current = resumeRevision;
          const nextContainer = nextLayer.getContainer?.();
          nextContainer?.classList.add("atc-tile-base");
          const maplibreMap = nextLayer.getMaplibreMap?.();
          cleanupDarkRoadShields = attachDarkRoadShieldImages(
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
            onReady: (reason) => {
              onReadinessChange?.({ ready: true, reason });
            },
          });
          setSelectionOpacity(
            layerRef.current,
            theme,
            selectionActiveRef.current,
          );
          attachOverlays(maplibreMap);
          applyTerrainAtmosphericShading(
            layerRef.current,
            sunLightRef.current,
            theme,
          );
        } catch (error) {
          removeLayer(nextLayer, map);
          layerRef.current = null;
          layerResumeRevisionRef.current = -1;
          onReadinessChange?.({ ready: true, reason: "init-failed" });
          if (shouldLogMapTileLayerFailure(error)) {
            console.error("[airport-map] failed to initialize map tiles", error);
          }
        }
      })
      .catch((error) => {
        if (cancelled || error?.name === "AbortError") return;
        onReadinessChange?.({ ready: true, reason: "style-failed" });
        console.error("[airport-map] failed to load localized map tiles", error);
      });

    return () => {
      cancelled = true;
      cleanupReadinessWatcher?.();
      cleanupStyleDataListener?.();
      cleanupDarkRoadShields?.();
      cleanupNightTrafficLights?.();
    };
  }, [map, theme, locale, labelLevel, baseLayer, onReadinessChange, resumeRevision]);

  useEffect(() => {
    setSelectionOpacity(layerRef.current, theme, selectionActive);
  }, [selectionActive, theme]);

  useEffect(() => {
    atmosphericHazeRef.current = atmosphericHaze;
    volumetricHandleRef.current?.setEnabled(Boolean(atmosphericHaze));
    applyToStyleLayer(layerRef.current, ATMOSPHERIC_HAZE_LAYER_ID, (maplibreMap) =>
      maplibreMap.setLayoutProperty(
        ATMOSPHERIC_HAZE_LAYER_ID,
        "visibility",
        atmosphericHaze ? "visible" : "none",
      ),
    );
  }, [atmosphericHaze]);

  useEffect(() => {
    const nextState: VolumetricAtmosphereState =
      volumetricAtmosphere || resolveVolumetricAtmosphereState({ theme, sunLight });
    volumetricAtmosphereRef.current = nextState;
    volumetricHandleRef.current?.updateState(nextState);
  }, [volumetricAtmosphere, theme, sunLight]);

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

const upstreamStyleCache = new Map<string, Promise<Record<string, any>>>();
const localizedStyleCache = new Map<string, Promise<Record<string, any>>>();

function fetchCachedUpstreamMapStyle(
  theme: string,
  params: URLSearchParams,
): Promise<Record<string, any>> {
  const normalizedTheme = theme === "light" ? "light" : "dark";
  const cacheKey = `${normalizedTheme}:${params.toString()}`;
  const existing = upstreamStyleCache.get(cacheKey);
  if (existing) return existing;
  if (upstreamStyleCache.size >= 16) {
    upstreamStyleCache.clear();
  }
  // Shared cache promise intentionally omits per-effect abort signal so rapid
  // theme toggles reuse in-flight style JSON instead of aborting and refetching.
  const pending = requestJson(`/api/proxy/map-style/${normalizedTheme}?${params}`).catch(
    (error) => {
      upstreamStyleCache.delete(cacheKey);
      throw error;
    },
  );
  upstreamStyleCache.set(cacheKey, pending);
  return pending;
}

async function loadLocalizedMapStyle({
  theme,
  locale,
  labelLevel,
  baseLayer,
}: Record<string, any>) {
  const normalizedTheme = theme === "light" ? "light" : "dark";
  const cacheKey = `${normalizedTheme}|${locale}|${labelLevel}|${baseLayer || ""}`;
  const cached = localizedStyleCache.get(cacheKey);
  if (cached) {
    return cached;
  }
  if (localizedStyleCache.size >= 24) {
    localizedStyleCache.clear();
  }
  const params = new URLSearchParams({
    locale,
    labels: labelLevel === "off" ? "0" : "1",
    v: MAP_STYLE_THEME_REVISION,
  });
  if (baseLayer) params.set("baseLayer", baseLayer);
  const pending = fetchCachedUpstreamMapStyle(normalizedTheme, params)
    .then((upstreamStyle) => {
      const proxiedStyle = buildProxiedMapLibreStyle(upstreamStyle);
      const themedStyle = resolveClientMapStyle({
        style: proxiedStyle,
        theme: normalizedTheme,
        baseLayer,
      });
      return buildLocalizedMapLibreStyle(themedStyle, {
        locale,
        labelLevel,
        theme: normalizedTheme,
      });
    })
    .catch((error) => {
      localizedStyleCache.delete(cacheKey);
      throw error;
    });
  localizedStyleCache.set(cacheKey, pending);
  return pending;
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

  guardMethod("_animateZoom");
  guardMethod("_zoomStart");
  guardMethod("_zoomEnd");
  guardMethod("_transitionEnd");
  guardMethod("_update");

  // During synchronous continuous wheel/trackpad zoom (setZoomAround with
  // animate: false), Leaflet fires `zoom` followed immediately by `zoomend` in
  // the exact same tick. Skipping _pinchZoom when Leaflet TouchZoom isn't
  // actively pinching avoids a redundant full MapLibre jumpTo() pass right
  // before _zoomEnd -> _update() -> _transformGL() runs for the exact same frame.
  if (typeof layer._pinchZoom === "function") {
    const originalPinchZoom = layer._pinchZoom;
    layer._pinchZoom = function guardedPinchZoom(...args) {
      if (!this?._map || !this?._glMap) return undefined;
      if (!this._map.touchZoom?._zooming) return undefined;
      return originalPinchZoom.apply(this, args);
    };
  }

  // Dedupe redundant _transformGL calls when center & zoom already match.
  if (typeof layer._transformGL === "function") {
    const originalTransformGL = layer._transformGL;
    layer._transformGL = function dedupedTransformGL(gl: any) {
      if (!this?._map || !gl) return undefined;
      const center = this._map.getCenter?.();
      const targetZoom = this._map.getZoom?.() - 1;
      const tr = gl.transform;
      if (
        center &&
        tr?.center &&
        Number.isFinite(targetZoom) &&
        Math.abs(tr.zoom - targetZoom) < 1e-6 &&
        Math.abs(tr.center.lng - center.lng) < 1e-7 &&
        Math.abs(tr.center.lat - center.lat) < 1e-7
      ) {
        return undefined;
      }
      return originalTransformGL.call(this, gl);
    };
  }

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

let cachedWebGlAvailable: boolean | null = null;

function hasWebGlContext() {
  if (cachedWebGlAvailable !== null) return cachedWebGlAvailable;
  const canvas = document.createElement("canvas");
  const context = (
    canvas.getContext("webgl2") ||
    canvas.getContext("webgl") ||
    canvas.getContext("experimental-webgl")
  ) as WebGLRenderingContext | WebGL2RenderingContext | null;
  if (context) {
    context.getExtension("WEBGL_lose_context")?.loseContext();
    cachedWebGlAvailable = true;
    return true;
  }
  cachedWebGlAvailable = false;
  return false;
}
