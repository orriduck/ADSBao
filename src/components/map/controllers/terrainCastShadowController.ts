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
import { subscribeMapInteractionGate } from "@/mechanisms/map/mapInteractionGate";

const MAX_DEM_TILE_CACHE = 64;
const demTileCache = new Map<string, HTMLImageElement>();
const demPixelCache = new Map<string, Uint8ClampedArray>();

const SHADOW_VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// GPU ray-marched mountain cast shadows + 6-direction horizon valley ambient
// occlusion (Sky-View AO), sampled from stitched AWS Terrarium DEM tiles.
// Wide soft atmospheric penumbra + pane-level GPU blur removes grain and keeps
// mountain shadows silky and organic across pan & zoom.
const SHADOW_FRAG_SRC = `
precision highp float;

varying vec2 v_uv;

uniform sampler2D u_demTex;
uniform vec2 u_texelSize;
uniform vec2 u_uvPad;
uniform vec2 u_sunDirPx;        // (+x east, +y south) unit direction toward sun
uniform float u_sunTan;
uniform float u_metersPerTexel;
uniform float u_verticalExag;
uniform float u_maxOpacity;

float decodeElevation(vec2 uv) {
  vec3 c = texture2D(u_demTex, clamp(uv, vec2(0.0), vec2(1.0))).rgb * 255.0;
  return c.r * 256.0 + c.g + c.b / 256.0 - 32768.0;
}

float ign(vec2 fragCoord) {
  return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 uv = u_uvPad + v_uv * (vec2(1.0) - 2.0 * u_uvPad);
  float h0 = max(0.0, decodeElevation(uv));

  float jitter = ign(gl_FragCoord.xy);
  float bestExcess = -1.0;
  float bestStep = 0.0;
  const int MAX_STEPS = 44;
  float stepTexels = 1.65;

  for (int i = 1; i <= MAX_STEPS; i++) {
    float stepF = (float(i) - 0.5 + jitter) * stepTexels;
    vec2 sampleUv = uv + u_sunDirPx * stepF * u_texelSize;
    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      break;
    }
    float hs = decodeElevation(sampleUv);
    if (hs <= h0 + 6.0) continue;
    float rise = (hs - h0) * u_verticalExag;
    float run = stepF * u_metersPerTexel;
    float excess = rise / max(run, 1.0) - u_sunTan;
    if (excess > bestExcess) {
      bestExcess = excess;
      bestStep = float(i);
    }
  }

  // Broad, silky Rayleigh penumbra so shadows read as soft atmospheric light
  float castShadow = 0.0;
  if (bestExcess > -0.045) {
    float penumbra = smoothstep(-0.045, 0.095, bestExcess);
    float distFade = exp(-bestStep / 40.0);
    castShadow = penumbra * (0.46 + 0.54 * distFade);
  }

  // 6-direction horizon valley ambient occlusion for sculptural mountain relief
  float occ = 0.0;
  float aoRadius = 5.5;
  for (int k = 0; k < 6; k++) {
    float ang = float(k) * 1.04719755 + jitter * 0.4;
    vec2 dir = vec2(cos(ang), sin(ang));
    float hNear = decodeElevation(uv + dir * (aoRadius * 0.5) * u_texelSize);
    float hFar = decodeElevation(uv + dir * aoRadius * u_texelSize);
    float slopeNear = max(0.0, (hNear - h0) * 2.1) / max(aoRadius * 0.5 * u_metersPerTexel, 1.0);
    float slopeFar = max(0.0, (hFar - h0) * 2.1) / max(aoRadius * u_metersPerTexel, 1.0);
    occ += clamp(max(slopeNear, slopeFar) * 0.65, 0.0, 1.0);
  }
  float valleyAo = smoothstep(0.10, 0.70, occ / 6.0) * 0.34;

  float combined = clamp(max(castShadow, valleyAo * 0.68) + castShadow * valleyAo * 0.22, 0.0, 1.0);
  float alpha = combined * u_maxOpacity;
  vec3 tint = mix(vec3(0.22, 0.31, 0.44), vec3(0.13, 0.23, 0.39), castShadow);
  gl_FragColor = vec4(tint * alpha, alpha);
}
`;

function loadTerrariumTileImage(
  z: number,
  x: number,
  y: number,
): Promise<HTMLImageElement | null> {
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
      if (demTileCache.size >= MAX_DEM_TILE_CACHE) {
        const oldest = demTileCache.keys().next().value;
        if (oldest) {
          demTileCache.delete(oldest);
          demPixelCache.delete(oldest);
        }
      }
      demTileCache.set(key, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function getTilePixels(key: string, img: HTMLImageElement): Uint8ClampedArray | null {
  const cached = demPixelCache.get(key);
  if (cached) return cached;
  try {
    const off = document.createElement("canvas");
    off.width = 256;
    off.height = 256;
    const octx = off.getContext("2d");
    if (!octx) return null;
    octx.drawImage(img, 0, 0, 256, 256);
    const pixels = octx.getImageData(0, 0, 256, 256).data;
    demPixelCache.set(key, pixels);
    return pixels;
  } catch {
    return null;
  }
}

type GpuShadowContext = {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  posBuf: WebGLBuffer;
  demTex: WebGLTexture;
  loc: Record<string, WebGLUniformLocation | number | null>;
};

function createGpuShadowContext(canvas: HTMLCanvasElement): GpuShadowContext | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  };

  const vert = compile(gl.VERTEX_SHADER, SHADOW_VERT_SRC);
  const frag = compile(gl.FRAGMENT_SHADER, SHADOW_FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const posBuf = gl.createBuffer();
  const demTex = gl.createTexture();
  if (!posBuf || !demTex) return null;

  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  gl.bindTexture(gl.TEXTURE_2D, demTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  return {
    gl,
    program,
    posBuf,
    demTex,
    loc: {
      pos: gl.getAttribLocation(program, "a_pos"),
      demTex: gl.getUniformLocation(program, "u_demTex"),
      texelSize: gl.getUniformLocation(program, "u_texelSize"),
      uvPad: gl.getUniformLocation(program, "u_uvPad"),
      sunDirPx: gl.getUniformLocation(program, "u_sunDirPx"),
      sunTan: gl.getUniformLocation(program, "u_sunTan"),
      metersPerTexel: gl.getUniformLocation(program, "u_metersPerTexel"),
      verticalExag: gl.getUniformLocation(program, "u_verticalExag"),
      maxOpacity: gl.getUniformLocation(program, "u_maxOpacity"),
    },
  };
}

// Quantize DEM zoom into 2 broad, stable bands so continuous zooming across
// regional/approach views almost never forces a shadow recompute.
function resolveStableDemZoom(zoom: number): number {
  if (zoom < 9.2) return 7;
  if (zoom < 12.2) return 8;
  return 9;
}

// Custom Leaflet Layer that hosts a shadow canvas directly inside a Leaflet
// pane with smooth crossfade opacity and 0.00ms/frame GPU CSS transform lockstep.
const BoundsCanvasLayer = (L as any).Layer.extend({
  initialize(canvas: HTMLCanvasElement, bounds: L.LatLngBounds, paneName: string) {
    this._canvas = canvas;
    this._bounds = bounds;
    this._paneName = paneName;
  },
  onAdd(map: any) {
    this._map = map;
    const pane = map.getPane(this._paneName);
    if (!pane) return;
    this._canvas.style.position = "absolute";
    this._canvas.style.pointerEvents = "none";
    this._canvas.style.transformOrigin = "0 0";
    this._canvas.style.transition = "opacity 420ms ease";
    pane.appendChild(this._canvas);
    this._reset();
  },
  onRemove() {
    if (this._canvas?.parentNode) {
      this._canvas.parentNode.removeChild(this._canvas);
    }
    this._map = null;
  },
  getEvents() {
    const events: Record<string, () => void> = {
      zoom: this._reset,
      viewreset: this._reset,
    };
    if (this._map?._zoomAnimated) {
      events.zoomanim = this._animateZoom;
    }
    return events;
  },
  setBounds(bounds: L.LatLngBounds) {
    this._bounds = bounds;
    if (this._map) this._reset();
  },
  setOpacity(value: number) {
    this._canvas.style.opacity = String(value);
  },
  _animateZoom(e: any) {
    const map = this._map;
    if (!map || !this._bounds) return;
    const scale = map.getZoomScale(e.zoom);
    const offset = map._latLngBoundsToNewLayerBounds(this._bounds, e.zoom, e.center).min;
    (L as any).DomUtil.setTransform(this._canvas, offset, scale);
  },
  _reset() {
    const map = this._map;
    if (!map || !this._bounds) return;
    const bounds = new L.Bounds(
      map.latLngToLayerPoint(this._bounds.getNorthWest()),
      map.latLngToLayerPoint(this._bounds.getSouthEast()),
    );
    const size = bounds.getSize();
    (L as any).DomUtil.setPosition(this._canvas, bounds.min);
    this._canvas.style.width = `${size.x}px`;
    this._canvas.style.height = `${size.y}px`;
  },
});

export type TerrainCastShadowHandle = {
  setEnabled: (enabled: boolean) => void;
  cleanup: () => void;
};

export function createLightTerrainCastShadowController(
  map: any,
  initialEnabled: boolean,
  sunLightRef: { current: SunPosition | null },
): TerrainCastShadowHandle | null {
  if (
    !map ||
    typeof map.containerPointToLatLng !== "function" ||
    typeof L.latLngBounds !== "function" ||
    typeof window === "undefined"
  ) {
    return null;
  }

  const container = map.getContainer?.();
  if (!container) return null;

  const paneName = "adsbaoTerrainCastShadowPane";
  let pane = map.getPane?.(paneName);
  if (!pane && typeof map.createPane === "function") {
    pane = map.createPane(paneName);
  }
  if (!pane) return null;
  pane.style.zIndex = "240";
  pane.style.pointerEvents = "none";
  pane.style.mixBlendMode = "multiply";
  // Soft GPU Gaussian blur eliminates ray-march grain & hard step edges so
  // mountain shadows read as smooth, atmospheric Rayleigh occlusion.
  pane.style.filter = "blur(3px)";
  let enabled = Boolean(initialEnabled);
  pane.style.display = enabled ? "" : "none";

  // Single offscreen GPU compute canvas + 2 lightweight display canvases for
  // seamless double-buffered crossfades whenever a distant pan/zoom refreshes.
  // Defer WebGL context creation until the first scheduled shadow pass so
  // switching Dark -> Light never compiles shaders on the toggle frame.
  const computeCanvas = document.createElement("canvas");
  let gpu: GpuShadowContext | null = null;
  let gpuInitAttempted = false;
  const ensureGpuContext = () => {
    if (!gpuInitAttempted) {
      gpuInitAttempted = true;
      gpu = createGpuShadowContext(computeCanvas);
    }
    return gpu;
  };
  const demStitchCanvas = document.createElement("canvas");
  const demStitchCtx = demStitchCanvas.getContext("2d");

  const slotCanvases = [
    document.createElement("canvas"),
    document.createElement("canvas"),
  ];
  let activeSlot = -1;
  const slotLayers: Array<any> = [null, null];

  let stopped = false;
  let renderSeq = 0;
  let rebuildTimer = 0;
  let fadeCleanupTimer = 0;

  // Coverage cache: skip recomputing completely while the viewport remains
  // comfortably inside our 85%-overscanned shadow sheet and within the same zoom band.
  let cachedBounds: L.LatLngBounds | null = null;
  let cachedZoom = Number.NaN;
  let cachedDemZoom = -1;
  let cachedSunKey = "";

  const clearAllLayers = () => {
    window.clearTimeout(fadeCleanupTimer);
    for (let i = 0; i < slotLayers.length; i += 1) {
      if (slotLayers[i]) {
        try {
          slotLayers[i].remove();
        } catch {
          // ignore teardown races
        }
        slotLayers[i] = null;
      }
    }
    activeSlot = -1;
    cachedBounds = null;
    cachedZoom = Number.NaN;
    cachedDemZoom = -1;
    cachedSunKey = "";
  };

  const isCachedCoverageStillValid = (
    w: number,
    h: number,
    zoom: number,
    demZoom: number,
    sunKey: string,
  ): boolean => {
    if (!cachedBounds || activeSlot < 0 || !slotLayers[activeSlot]) return false;
    if (sunKey !== cachedSunKey) return false;
    // Allow generous zoom drift (+/- 1.35 levels) within the same DEM band
    if (demZoom !== cachedDemZoom && Math.abs(zoom - cachedZoom) >= 0.85) return false;
    if (Math.abs(zoom - cachedZoom) > 1.6) return false;
    // Check current viewport (with 8% safety margin) stays strictly inside cachedBounds
    const marginX = w * 0.08;
    const marginY = h * 0.08;
    const viewNw = map.containerPointToLatLng([-marginX, -marginY]);
    const viewSe = map.containerPointToLatLng([w + marginX, h + marginY]);
    const viewBounds = L.latLngBounds(viewNw, viewSe);
    return cachedBounds.contains(viewBounds);
  };

  const recomputeCastShadows = async () => {
    if (stopped || !enabled) return;
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 10;
    if (w < 64 || h < 64 || zoom < 6) {
      clearAllLayers();
      return;
    }

    const demZoom = resolveStableDemZoom(zoom);
    const sunParams = resolveCastShadowSun(sunLightRef.current);
    const sunKey = `${Math.round(sunParams.azimuthDeg / 3)}:${Math.round(sunParams.elevationDeg / 2)}`;

    // Fast path: viewport is still covered by the cached overscanned shadow sheet!
    if (isCachedCoverageStillValid(w, h, zoom, demZoom, sunKey)) {
      return;
    }

    const seq = ++renderSeq;

    // Generous 85% overscan (2.7x x 2.7x viewport) so typical local panning &
    // zooming around an airport/metro area requires ZERO shadow recomputation.
    const overscanFrac = 0.85;
    const ox = w * overscanFrac;
    const oy = h * overscanFrac;
    const nwLatLng = map.containerPointToLatLng([-ox, -oy]);
    const seLatLng = map.containerPointToLatLng([w + ox, h + oy]);
    const overlayBounds = L.latLngBounds(nwLatLng, seLatLng);

    const nTiles = 2 ** demZoom;
    const totalPxW = w + ox * 2;
    const totalPxH = h + oy * 2;
    const aspect = totalPxH / Math.max(1, totalPxW);

    const gridW = gpu ? 420 : 144;
    const gridH = Math.max(96, Math.round(aspect * gridW));
    const pad = gpu ? 56 : 20;
    const fullW = gridW + pad * 2;
    const fullH = gridH + pad * 2;

    const padPxX = (pad / gridW) * totalPxW;
    const padPxY = (pad / gridH) * totalPxH;
    const paddedNw = map.containerPointToLatLng([-ox - padPxX, -oy - padPxY]);
    const paddedSe = map.containerPointToLatLng([w + ox + padPxX, h + oy + padPxY]);

    const nwTile = latLonToTilePixel(paddedNw.lat, paddedNw.lng, demZoom);
    const seTile = latLonToTilePixel(paddedSe.lat, paddedSe.lng, demZoom);
    const minTx = Math.min(nwTile.tileX, seTile.tileX);
    const maxTx = Math.max(nwTile.tileX, seTile.tileX);
    const minTy = Math.max(0, Math.min(nwTile.tileY, seTile.tileY));
    const maxTy = Math.min(nTiles - 1, Math.max(nwTile.tileY, seTile.tileY));

    const neededTiles = new Map<string, { rawX: number; x: number; y: number }>();
    for (let ty = minTy; ty <= maxTy; ty += 1) {
      for (let tx = minTx; tx <= maxTx; tx += 1) {
        const wrappedX = ((tx % nTiles) + nTiles) % nTiles;
        const key = `${demZoom}/${wrappedX}/${ty}`;
        if (!neededTiles.has(key)) {
          neededTiles.set(key, { rawX: tx, x: wrappedX, y: ty });
        }
      }
    }

    if (neededTiles.size === 0 || neededTiles.size > 64) return;

    const loadedImages = new Map<string, HTMLImageElement>();
    await Promise.all(
      Array.from(neededTiles.entries()).map(async ([key, { x, y }]) => {
        const img = await loadTerrariumTileImage(demZoom, x, y);
        if (img) loadedImages.set(key, img);
      }),
    );

    if (stopped || seq !== renderSeq || loadedImages.size === 0) return;

    const center = map.getCenter?.() || { lat: 37.6 };
    const metersPerScreenPx =
      (156543.03392 * Math.cos((center.lat * Math.PI) / 180)) / 2 ** zoom;
    const metersPerGridCell = metersPerScreenPx * ((totalPxW / gridW + totalPxH / gridH) * 0.5);

    const nextSlot = activeSlot === 0 ? 1 : 0;
    const targetCanvas = slotCanvases[nextSlot];
    targetCanvas.width = gridW;
    targetCanvas.height = gridH;
    const targetCtx = targetCanvas.getContext("2d");
    if (!targetCtx) return;

    const activeGpu = ensureGpuContext();
    if (activeGpu && demStitchCtx) {
      demStitchCanvas.width = fullW;
      demStitchCanvas.height = fullH;
      demStitchCtx.imageSmoothingEnabled = false;
      demStitchCtx.fillStyle = "rgb(128, 0, 0)";
      demStitchCtx.fillRect(0, 0, fullW, fullH);

      const nwFloatX = nwTile.tileX + nwTile.px / 256;
      const nwFloatY = nwTile.tileY + nwTile.py / 256;
      const seFloatX = seTile.tileX + seTile.px / 256;
      const seFloatY = seTile.tileY + seTile.py / 256;
      const spanTilesX = Math.max(1e-4, seFloatX - nwFloatX);
      const spanTilesY = Math.max(1e-4, seFloatY - nwFloatY);

      for (const [key, { rawX, y }] of neededTiles.entries()) {
        const img = loadedImages.get(key);
        if (!img) continue;
        const dx = ((rawX - nwFloatX) / spanTilesX) * fullW;
        const dy = ((y - nwFloatY) / spanTilesY) * fullH;
        const dw = (1 / spanTilesX) * fullW;
        const dh = (1 / spanTilesY) * fullH;
        demStitchCtx.drawImage(img, dx, dy, dw, dh);
      }

      if (computeCanvas.width !== gridW || computeCanvas.height !== gridH) {
        computeCanvas.width = gridW;
        computeCanvas.height = gridH;
      }

      const { gl, program, posBuf, demTex, loc } = activeGpu;
      gl.viewport(0, 0, gridW, gridH);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(loc.pos as number);
      gl.vertexAttribPointer(loc.pos as number, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, demTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        demStitchCanvas,
      );

      const azRad = (sunParams.azimuthDeg * Math.PI) / 180;
      const sunTan = Math.tan(
        (Math.max(4, Math.min(45, sunParams.elevationDeg)) * Math.PI) / 180,
      );

      gl.uniform1i(loc.demTex as WebGLUniformLocation, 0);
      gl.uniform2f(loc.texelSize as WebGLUniformLocation, 1 / fullW, 1 / fullH);
      gl.uniform2f(loc.uvPad as WebGLUniformLocation, pad / fullW, pad / fullH);
      gl.uniform2f(loc.sunDirPx as WebGLUniformLocation, Math.sin(azRad), -Math.cos(azRad));
      gl.uniform1f(loc.sunTan as WebGLUniformLocation, sunTan);
      gl.uniform1f(loc.metersPerTexel as WebGLUniformLocation, metersPerGridCell);
      gl.uniform1f(loc.verticalExag as WebGLUniformLocation, 4.2);
      gl.uniform1f(loc.maxOpacity as WebGLUniformLocation, sunParams.maxOpacity * 1.05);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      targetCtx.clearRect(0, 0, gridW, gridH);
      targetCtx.drawImage(computeCanvas, 0, 0);
    } else {
      const cellPxX = totalPxW / gridW;
      const cellPxY = totalPxH / gridH;
      const elevations = new Float32Array(fullW * fullH);
      for (let gy = 0; gy < fullH; gy += 1) {
        const sy = -oy + (gy - pad + 0.5) * cellPxY;
        for (let gx = 0; gx < fullW; gx += 1) {
          const sx = -ox + (gx - pad + 0.5) * cellPxX;
          const ll = map.containerPointToLatLng([sx, sy]);
          const tp = latLonToTilePixel(ll.lat, ll.lng, demZoom);
          const wrappedX = ((tp.tileX % nTiles) + nTiles) % nTiles;
          const clampedY = Math.max(0, Math.min(nTiles - 1, tp.tileY));
          const key = `${demZoom}/${wrappedX}/${clampedY}`;
          const img = loadedImages.get(key);
          if (!img) continue;
          const pixels = getTilePixels(key, img);
          if (!pixels) continue;
          const idx = (tp.py * 256 + tp.px) * 4;
          elevations[gy * fullW + gx] = decodeTerrariumElevationMeters(
            pixels[idx],
            pixels[idx + 1],
            pixels[idx + 2],
          );
        }
      }
      const fullShadow = computeTerrainCastShadowField({
        elevations,
        width: fullW,
        height: fullH,
        metersPerPixel: metersPerGridCell,
        azimuthDeg: sunParams.azimuthDeg,
        elevationDeg: sunParams.elevationDeg,
      });
      const imgData = targetCtx.createImageData(gridW, gridH);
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
      targetCtx.putImageData(imgData, 0, 0);
    }

    if (stopped || seq !== renderSeq) return;

    const prevSlot = activeSlot;
    targetCanvas.style.opacity = "0";
    if (slotLayers[nextSlot]) {
      slotLayers[nextSlot].setBounds(overlayBounds);
    } else {
      slotLayers[nextSlot] = new BoundsCanvasLayer(targetCanvas, overlayBounds, paneName);
      slotLayers[nextSlot].addTo(map);
    }

    // Crossfade smoothly from old sheet to new sheet over 420ms — zero pop!
    window.requestAnimationFrame(() => {
      if (stopped || seq !== renderSeq) return;
      slotLayers[nextSlot]?.setOpacity(1);
      if (prevSlot >= 0 && prevSlot !== nextSlot && slotLayers[prevSlot]) {
        slotLayers[prevSlot].setOpacity(0);
        window.clearTimeout(fadeCleanupTimer);
        fadeCleanupTimer = window.setTimeout(() => {
          if (stopped) return;
          if (activeSlot !== prevSlot && slotLayers[prevSlot]) {
            try {
              slotLayers[prevSlot].remove();
            } catch {
              // ignore
            }
            slotLayers[prevSlot] = null;
          }
        }, 460);
      }
    });

    activeSlot = nextSlot;
    cachedBounds = overlayBounds;
    cachedZoom = zoom;
    cachedDemZoom = demZoom;
    cachedSunKey = sunKey;
  };

  const scheduleRecompute = (delayMs = 180) => {
    if (stopped || !enabled) return;
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      void recomputeCastShadows();
    }, delayMs);
  };

  const unsubscribeGate = subscribeMapInteractionGate(map, {
    onSettle: () => {
      if (enabled) scheduleRecompute(160);
    },
  });

  if (enabled) {
    scheduleRecompute(220);
  }

  return {
    setEnabled(nextEnabled: boolean) {
      const normalized = Boolean(nextEnabled);
      if (normalized === enabled) return;
      enabled = normalized;
      if (!enabled) {
        renderSeq += 1;
        window.clearTimeout(rebuildTimer);
        pane.style.display = "none";
        return;
      }
      pane.style.display = "";
      scheduleRecompute(240);
    },
    cleanup() {
      stopped = true;
      enabled = false;
      renderSeq += 1;
      window.clearTimeout(rebuildTimer);
      window.clearTimeout(fadeCleanupTimer);
      unsubscribeGate();
      clearAllLayers();
      pane.style.filter = "";
      pane.style.display = "";
      if (gpu) {
        gpu.gl.deleteTexture(gpu.demTex);
        gpu.gl.deleteBuffer(gpu.posBuf);
        gpu.gl.deleteProgram(gpu.program);
        gpu.gl.getExtension("WEBGL_lose_context")?.loseContext();
        gpu = null;
      }
    },
  };
}

export function shouldEnableLightTerrainCastShadows(
  theme: string,
  baseLayer: string,
): boolean {
  return isLightMapTheme(theme) && shouldApplyReadableTerrain(baseLayer);
}
