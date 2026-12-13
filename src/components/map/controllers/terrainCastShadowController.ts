import L from "leaflet";
import { isLightMapTheme } from "@/models/airport/airportMapModel";
import { shouldApplyReadableTerrain } from "@/models/airport/mapTileLanguageModel";
import type { SunPosition } from "@/models/airport/sunPositionModel";
import {
  TERRARIUM_TILE_URL_TEMPLATE,
  computeTerrainCastShadowField,
  decodeTerrariumElevationMeters,
  latLonToTilePixel,
  resolveCastShadowSun,
} from "@/models/airport/terrainCastShadowModel";

const MAX_DEM_TILE_CACHE = 48;
const demTileCache = new Map<string, Uint8ClampedArray>();

function loadTerrariumTilePixels(z: number, x: number, y: number): Promise<Uint8ClampedArray | null> {
  const key = `${z}/${x}/${y}`;
  const cached = demTileCache.get(key);
  if (cached) return Promise.resolve(cached);

  const url = TERRARIUM_TILE_URL_TEMPLATE
    .replace("{z}", String(z))
    .replace("{x}", String(x))
    .replace("{y}", String(y));

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const off = document.createElement("canvas");
        off.width = 256;
        off.height = 256;
        const octx = off.getContext("2d");
        if (!octx) {
          resolve(null);
          return;
        }
        octx.drawImage(img, 0, 0, 256, 256);
        const pixels = octx.getImageData(0, 0, 256, 256).data;
        if (demTileCache.size >= MAX_DEM_TILE_CACHE) {
          const oldest = demTileCache.keys().next().value;
          if (oldest) demTileCache.delete(oldest);
        }
        demTileCache.set(key, pixels);
        resolve(pixels);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function attachLightTerrainCastShadowCanvas(
  map: any,
  theme: string,
  baseLayer: string,
  sunLightRef: { current: SunPosition | null },
) {
  if (
    !isLightMapTheme(theme) ||
    !shouldApplyReadableTerrain(baseLayer) ||
    !map ||
    typeof map.containerPointToLatLng !== "function" ||
    typeof L.imageOverlay !== "function" ||
    typeof window === "undefined"
  ) {
    return null;
  }

  const container = map.getContainer?.();
  if (!container) return null;

  // Dedicated Leaflet pane between tilePane (200) and overlayPane (400).
  // Placing L.imageOverlay in a map pane makes pan, inertia, and zoom
  // 100% GPU CSS-transformed in lockstep with the map at 0.00 ms/frame.
  const paneName = "adsbaoTerrainCastShadowPane";
  let pane = map.getPane?.(paneName);
  if (!pane && typeof map.createPane === "function") {
    pane = map.createPane(paneName);
  }
  if (!pane) return null;
  pane.style.zIndex = "240";
  pane.style.pointerEvents = "none";
  pane.style.mixBlendMode = "multiply";

  let stopped = false;
  let renderSeq = 0;
  let rebuildTimer = 0;
  let activeOverlay: any = null;

  const removeActiveOverlay = () => {
    if (activeOverlay) {
      try {
        activeOverlay.remove();
      } catch {
        // Ignore teardown races
      }
      activeOverlay = null;
    }
  };

  const recomputeCastShadows = async () => {
    if (stopped) return;
    const seq = ++renderSeq;
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 10;
    if (w < 64 || h < 64 || zoom < 6) {
      removeActiveOverlay();
      return;
    }

    // Overscan 30% beyond viewport so panning/zooming never exposes clipped edges
    const overscanFrac = 0.3;
    const ox = w * overscanFrac;
    const oy = h * overscanFrac;
    const nwLatLng = map.containerPointToLatLng([-ox, -oy]);
    const seLatLng = map.containerPointToLatLng([w + ox, h + oy]);
    const overlayBounds = L.latLngBounds(nwLatLng, seLatLng);

    const demZoom = Math.min(9, Math.max(6, Math.floor(zoom) - 2));
    const gridW = 144;
    const gridH = Math.max(80, Math.round(((h + oy * 2) / (w + ox * 2)) * gridW));
    const pad = 22;
    const fullW = gridW + pad * 2;
    const fullH = gridH + pad * 2;

    const totalPxW = w + ox * 2;
    const totalPxH = h + oy * 2;
    const cellPxX = totalPxW / gridW;
    const cellPxY = totalPxH / gridH;

    const neededTiles = new Map<string, { x: number; y: number }>();
    const sampleCoords = new Array<{ tileKey: string; px: number; py: number }>(fullW * fullH);
    const nTiles = 2 ** demZoom;

    for (let gy = 0; gy < fullH; gy += 1) {
      const sy = -oy + (gy - pad + 0.5) * cellPxY;
      for (let gx = 0; gx < fullW; gx += 1) {
        const sx = -ox + (gx - pad + 0.5) * cellPxX;
        const ll = map.containerPointToLatLng([sx, sy]);
        const tp = latLonToTilePixel(ll.lat, ll.lng, demZoom);
        const wrappedX = ((tp.tileX % nTiles) + nTiles) % nTiles;
        const clampedY = Math.max(0, Math.min(nTiles - 1, tp.tileY));
        const tileKey = `${demZoom}/${wrappedX}/${clampedY}`;
        if (!neededTiles.has(tileKey)) {
          neededTiles.set(tileKey, { x: wrappedX, y: clampedY });
        }
        sampleCoords[gy * fullW + gx] = { tileKey, px: tp.px, py: tp.py };
      }
    }

    if (neededTiles.size > 48) return;

    const loadedTiles = new Map<string, Uint8ClampedArray>();
    await Promise.all(
      Array.from(neededTiles.entries()).map(async ([key, { x, y }]) => {
        const pixels = await loadTerrariumTilePixels(demZoom, x, y);
        if (pixels) loadedTiles.set(key, pixels);
      }),
    );

    if (stopped || seq !== renderSeq || loadedTiles.size === 0) return;

    const elevations = new Float32Array(fullW * fullH);
    for (let i = 0; i < sampleCoords.length; i += 1) {
      const sc = sampleCoords[i];
      const pixels = loadedTiles.get(sc.tileKey);
      if (!pixels) continue;
      const idx = (sc.py * 256 + sc.px) * 4;
      elevations[i] = decodeTerrariumElevationMeters(pixels[idx], pixels[idx + 1], pixels[idx + 2]);
    }

    const center = map.getCenter?.() || { lat: 37.6 };
    const metersPerScreenPx =
      (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** zoom;
    const metersPerGridCell = metersPerScreenPx * ((cellPxX + cellPxY) * 0.5);

    const sunParams = resolveCastShadowSun(sunLightRef.current);
    const fullShadow = computeTerrainCastShadowField({
      elevations,
      width: fullW,
      height: fullH,
      metersPerPixel: metersPerGridCell,
      azimuthDeg: sunParams.azimuthDeg,
      elevationDeg: sunParams.elevationDeg,
    });

    const off = document.createElement("canvas");
    off.width = gridW;
    off.height = gridH;
    const octx = off.getContext("2d");
    if (!octx) return;
    const imgData = octx.createImageData(gridW, gridH);
    const buf = imgData.data;

    for (let y = 0; y < gridH; y += 1) {
      const srcRow = (y + pad) * fullW + pad;
      const dstRow = y * gridW;
      for (let x = 0; x < gridW; x += 1) {
        const s = fullShadow[srcRow + x];
        const o = (dstRow + x) * 4;
        if (s > 0.01) {
          buf[o] = 30;
          buf[o + 1] = 54;
          buf[o + 2] = 92;
          buf[o + 3] = Math.round(s * sunParams.maxOpacity * 255);
        } else {
          buf[o + 3] = 0;
        }
      }
    }
    octx.putImageData(imgData, 0, 0);

    const dataUrl = off.toDataURL("image/png");
    if (stopped || seq !== renderSeq) return;

    // Pre-decode the tiny PNG before swapping so the single L.imageOverlay
    // updates atomically in one frame — zero blink and zero 2x multiply stacking.
    const preload = new Image();
    preload.src = dataUrl;
    try {
      await preload.decode();
    } catch {
      // Fallback: proceed immediately
    }
    if (stopped || seq !== renderSeq) return;

    if (activeOverlay) {
      activeOverlay.setBounds(overlayBounds);
      activeOverlay.setUrl(dataUrl);
    } else {
      activeOverlay = L.imageOverlay(dataUrl, overlayBounds, {
        pane: paneName,
        interactive: false,
        opacity: 1,
      });
      activeOverlay.addTo(map);
    }
  };

  const scheduleRecompute = (delayMs = 240) => {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      void recomputeCastShadows();
    }, delayMs);
  };

  // Never hide on movestart/zoomstart: the L.imageOverlay stays 100% locked
  // to the terrain via Leaflet's GPU CSS transform, then refreshes seamlessly
  // after moveend/zoomend.
  const handleMoveEnd = () => {
    scheduleRecompute(240);
  };

  map.on?.("moveend", handleMoveEnd);
  map.on?.("zoomend", handleMoveEnd);
  map.on?.("resize", handleMoveEnd);

  scheduleRecompute(280);

  return () => {
    stopped = true;
    renderSeq += 1;
    window.clearTimeout(rebuildTimer);
    map.off?.("moveend", handleMoveEnd);
    map.off?.("zoomend", handleMoveEnd);
    map.off?.("resize", handleMoveEnd);
    removeActiveOverlay();
  };
}
