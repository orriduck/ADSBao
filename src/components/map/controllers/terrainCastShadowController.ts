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

const MAX_DEM_TILE_CACHE = 48;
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
// occlusion (Sky-View AO), sampled directly from a stitched AWS Terrarium DEM
// texture at ~10x higher resolution than the legacy CPU grid.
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

// Interleaved gradient noise breaks ray-march step banding cleanly
float ign(vec2 fragCoord) {
  return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
}

void main() {
  // Map inner output [0..1] into padded DEM texture space
  vec2 uv = u_uvPad + v_uv * (vec2(1.0) - 2.0 * u_uvPad);
  float h0 = max(0.0, decodeElevation(uv));

  float jitter = ign(gl_FragCoord.xy);
  float bestExcess = -1.0;
  float bestStep = 0.0;
  const int MAX_STEPS = 48;
  float stepTexels = 1.6;

  for (int i = 1; i <= MAX_STEPS; i++) {
    float stepF = (float(i) - 0.5 + jitter) * stepTexels;
    vec2 sampleUv = uv + u_sunDirPx * stepF * u_texelSize;
    if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
      break;
    }
    float hs = decodeElevation(sampleUv);
    if (hs <= h0 + 5.0) continue;
    float rise = (hs - h0) * u_verticalExag;
    float run = stepF * u_metersPerTexel;
    float excess = rise / max(run, 1.0) - u_sunTan;
    if (excess > bestExcess) {
      bestExcess = excess;
      bestStep = float(i);
    }
  }

  float castShadow = 0.0;
  if (bestExcess > -0.025) {
    float penumbra = smoothstep(-0.025, 0.055, bestExcess);
    float distFade = exp(-bestStep / 46.0);
    castShadow = penumbra * (0.50 + 0.50 * distFade);
  }

  // 6-direction short-range horizon valley ambient occlusion (sculptural relief
  // in canyons & foothills even when the sun is high)
  float occ = 0.0;
  float aoRadius = 5.5;
  for (int k = 0; k < 6; k++) {
    float ang = float(k) * 1.04719755 + jitter * 0.5;
    vec2 dir = vec2(cos(ang), sin(ang));
    float hNear = decodeElevation(uv + dir * (aoRadius * 0.5) * u_texelSize);
    float hFar = decodeElevation(uv + dir * aoRadius * u_texelSize);
    float slopeNear = max(0.0, (hNear - h0) * 2.2) / max(aoRadius * 0.5 * u_metersPerTexel, 1.0);
    float slopeFar = max(0.0, (hFar - h0) * 2.2) / max(aoRadius * u_metersPerTexel, 1.0);
    occ += clamp(max(slopeNear, slopeFar) * 0.7, 0.0, 1.0);
  }
  float valleyAo = smoothstep(0.08, 0.65, occ / 6.0) * 0.36;

  // Combine cast shadow + valley AO with cool Rayleigh slate-blue shadow tint
  float combined = clamp(max(castShadow, valleyAo * 0.72) + castShadow * valleyAo * 0.25, 0.0, 1.0);
  float alpha = combined * u_maxOpacity;
  // Slightly deeper cool indigo in full umbra, softer slate-blue in valley AO
  vec3 tint = mix(vec3(0.20, 0.29, 0.42), vec3(0.11, 0.21, 0.37), castShadow);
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

// Custom Leaflet Layer that hosts our WebGL/2D shadow canvas directly inside a
// Leaflet map pane, mirroring L.ImageOverlay's GPU CSS transform lockstep with
// zero PNG encoding/decoding overhead.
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

  const outputCanvas = document.createElement("canvas");
  const gpu = createGpuShadowContext(outputCanvas);
  const demStitchCanvas = document.createElement("canvas");
  const demStitchCtx = demStitchCanvas.getContext("2d");

  let stopped = false;
  let renderSeq = 0;
  let rebuildTimer = 0;
  let activeLayer: any = null;

  const removeActiveLayer = () => {
    if (activeLayer) {
      try {
        activeLayer.remove();
      } catch {
        // Ignore teardown races
      }
      activeLayer = null;
    }
  };

  const recomputeCastShadows = async () => {
    if (stopped) return;
    const seq = ++renderSeq;
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 10;
    if (w < 64 || h < 64 || zoom < 6) {
      removeActiveLayer();
      return;
    }

    // Overscan 30% beyond viewport so panning/zooming never exposes clipped edges
    const overscanFrac = 0.3;
    const ox = w * overscanFrac;
    const oy = h * overscanFrac;
    const nwLatLng = map.containerPointToLatLng([-ox, -oy]);
    const seLatLng = map.containerPointToLatLng([w + ox, h + oy]);
    const overlayBounds = L.latLngBounds(nwLatLng, seLatLng);

    const demZoom = Math.min(10, Math.max(6, Math.floor(zoom) - 1));
    const nTiles = 2 ** demZoom;
    const totalPxW = w + ox * 2;
    const totalPxH = h + oy * 2;
    const aspect = totalPxH / Math.max(1, totalPxW);

    // High-res GPU texture when WebGL is available; modest grid for CPU fallback
    const gridW = gpu ? 448 : 144;
    const gridH = Math.max(80, Math.round(aspect * gridW));
    const pad = gpu ? 64 : 22;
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

    if (neededTiles.size === 0 || neededTiles.size > 48) return;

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
    const sunParams = resolveCastShadowSun(sunLightRef.current);

    if (gpu && demStitchCtx) {
      // Stitch raw Terrarium DEM tiles directly onto a 2D canvas with nearest-neighbor
      // imageSmoothingEnabled=false so RGB elevation bits stay exact (no bit-corrupting blur!).
      demStitchCanvas.width = fullW;
      demStitchCanvas.height = fullH;
      demStitchCtx.imageSmoothingEnabled = false;
      // Fill sea-level Terrarium RGB (128, 0, 0 -> 0m) for missing/ocean tiles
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

      if (outputCanvas.width !== gridW || outputCanvas.height !== gridH) {
        outputCanvas.width = gridW;
        outputCanvas.height = gridH;
      }

      const { gl, program, posBuf, demTex, loc } = gpu;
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
      gl.uniform1f(loc.verticalExag as WebGLUniformLocation, 4.4);
      gl.uniform1f(loc.maxOpacity as WebGLUniformLocation, sunParams.maxOpacity * 1.12);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      // Fallback CPU path when WebGL is unavailable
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
      outputCanvas.width = gridW;
      outputCanvas.height = gridH;
      const octx = outputCanvas.getContext("2d");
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
    }

    if (stopped || seq !== renderSeq) return;

    if (activeLayer) {
      activeLayer.setBounds(overlayBounds);
    } else {
      activeLayer = new BoundsCanvasLayer(outputCanvas, overlayBounds, paneName);
      activeLayer.addTo(map);
    }
  };

  const scheduleRecompute = (delayMs = 120) => {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => {
      void recomputeCastShadows();
    }, delayMs);
  };

  const unsubscribeGate = subscribeMapInteractionGate(map, {
    onSettle: () => scheduleRecompute(90),
  });

  scheduleRecompute(220);

  return () => {
    stopped = true;
    renderSeq += 1;
    window.clearTimeout(rebuildTimer);
    unsubscribeGate();
    removeActiveLayer();
    if (gpu) {
      gpu.gl.deleteTexture(gpu.demTex);
      gpu.gl.deleteBuffer(gpu.posBuf);
      gpu.gl.deleteProgram(gpu.program);
    }
  };
}
