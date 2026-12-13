import {
  resolveVolumetricZoomFactor,
  type VolumetricAtmosphereState,
} from "@/models/airport/volumetricAtmosphereModel";

const IDLE_FRAME_INTERVAL_MS = 33; // ~30 fps when idle (< 0.4ms GPU/frame)

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// World-space anchored volumetric cloud, cloud-shadow, and low-level fog shader.
// Every pixel maps directly to normalized Web Mercator coordinates [0..1]^2 so
// clouds and ground shadows stay 100% locked to Earth's geography during pan & zoom.
const FRAG_SRC = `
precision highp float;

varying vec2 v_uv;

uniform vec2 u_mercOrigin;    // top-left viewport corner in [0..1] Web Mercator
uniform vec2 u_mercSpan;      // viewport width/height in [0..1] Web Mercator
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_zoom;
uniform float u_isLight;
uniform float u_cloudCoverage;
uniform float u_fogDensity;
uniform float u_cloudZoomAlpha;
uniform float u_fogZoomAlpha;
uniform vec2 u_driftVel;
uniform vec2 u_sunDir;        // +x east, +y south (direction toward sun)
uniform float u_sunStrength;
uniform float u_shadowOffsetScale;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);

float fbm4(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise(p);
    p = ROT * p * 2.04 + vec2(13.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float cloudDensityField(vec2 worldP, float coverage) {
  // Subtle domain warp for organic cumulus / stratocumulus wisps
  vec2 warp = vec2(
    fbm4(worldP * 0.55 + vec2(4.1, 1.7)),
    fbm4(worldP * 0.55 + vec2(9.3, 6.4))
  );
  float base = fbm4(worldP + (warp - 0.5) * 0.72);
  float detail = valueNoise(worldP * 3.6 - warp * 1.1) * 0.16;
  float raw = base * 0.88 + detail;
  // Map coverage [0.08..0.84] to smooth density threshold
  float threshold = mix(0.69, 0.30, coverage);
  float softness = mix(0.20, 0.34, coverage);
  return smoothstep(threshold, threshold + softness, raw);
}

void main() {
  // Screen-space top-down Y (v_uv.y = 1 at top in WebGL, flip for Mercator +Y south)
  vec2 screenFrac = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 merc = u_mercOrigin + screenFrac * u_mercSpan;

  // Pick a natural physical cloud wavelength (~14-28 km cumulus decks) that feels
  // consistent across approach and regional zoom levels.
  float cloudFreq = 1650.0;
  vec2 drift = u_driftVel * u_time;
  vec2 pCloud = (merc - drift) * cloudFreq;

  // High-altitude cirrus / secondary deck drifts slightly faster & at coarser scale
  vec2 pHigh = (merc - drift * 1.45) * (cloudFreq * 0.48) + vec2(19.4, -7.2);

  float mainDeck = cloudDensityField(pCloud, u_cloudCoverage);
  float highWisps = cloudDensityField(pHigh, u_cloudCoverage * 0.72) * 0.45;
  float cloud = clamp(mainDeck + highWisps * (1.0 - mainDeck * 0.55), 0.0, 1.0);

  // Volumetric Beer-Lambert directional self-shadowing: sample slightly toward sun
  float sunStep = 0.22;
  float towardSun = cloudDensityField(pCloud + u_sunDir * sunStep, u_cloudCoverage);
  float litEdge = clamp(0.58 + (cloud - towardSun) * 1.35, 0.0, 1.0);
  // Forward scattering silver lining on thinner cloud edges
  float silverLining = smoothstep(0.08, 0.42, cloud) * (1.0 - smoothstep(0.42, 0.88, cloud)) * litEdge;

  // Ground cloud shadow projected opposite the sun vector (light mode)
  vec2 shadowVec = -u_sunDir * (0.48 * u_shadowOffsetScale);
  float groundShadowRaw = cloudDensityField(pCloud - shadowVec, u_cloudCoverage);
  // Soften shadow slightly so it reads as high-altitude diffuse occlusion
  float groundShadow = smoothstep(0.10, 0.85, groundShadowRaw);

  // Stratified low-level mist / fog field (slower drift, broader patches)
  vec2 pFog = (merc - drift * 0.35) * 920.0 + vec2(-31.2, 14.8);
  float fogNoise = fbm4(pFog);
  float fogPatch = mix(0.55, 1.0, smoothstep(0.24, 0.78, fogNoise));
  float fogAmount = clamp(u_fogDensity * fogPatch, 0.0, 1.0) * u_fogZoomAlpha;

  // Gentle radial viewport vignette keeps map edges airy without harsh borders
  vec2 centerD = screenFrac - 0.5;
  float edgeSoft = 1.0 - smoothstep(0.42, 0.78, length(centerD)) * 0.16;

  float cloudVis = cloud * u_cloudZoomAlpha * edgeSoft;
  float shadowVis = groundShadow * u_cloudZoomAlpha * edgeSoft;

  vec3 outColor = vec3(0.0);
  float outAlpha = 0.0;

  if (u_isLight > 0.5) {
    // 1. Soft atmospheric cloud shadow on the lit landscape (cool slate-blue)
    float shadowAlpha = shadowVis * (0.14 + 0.06 * u_sunStrength) * (1.0 - cloudVis * 0.75);
    vec3 shadowCol = vec3(0.16, 0.24, 0.36);

    // 2. Low-level METAR mist / valley fog veil (clean neutral atmospheric silver-white)
    float fogAlpha = fogAmount * 0.36;
    vec3 fogCol = mix(vec3(0.84, 0.88, 0.92), vec3(0.94, 0.95, 0.97), u_sunStrength);

    // 3. Volumetric clouds: bright sunlit tops + soft cool neutral undersides
    vec3 cloudShadowSide = vec3(0.76, 0.80, 0.85);
    vec3 cloudLitSide = mix(vec3(0.95, 0.96, 0.97), vec3(0.99, 0.985, 0.97), u_sunStrength);
    vec3 cloudCol = mix(cloudShadowSide, cloudLitSide, litEdge) + vec3(0.05) * silverLining;
    // Keep clouds translucent & refined so runways, coastlines, and cities stay legible
    float cloudAlpha = cloudVis * mix(0.26, 0.44, u_cloudCoverage);

    // Composite shadow -> fog -> cloud in straight alpha
    vec3 col = shadowCol;
    float a = shadowAlpha;

    float invA = 1.0 - fogAlpha;
    col = (fogCol * fogAlpha + col * a * invA) / max(fogAlpha + a * invA, 0.0001);
    a = fogAlpha + a * invA;

    float invC = 1.0 - cloudAlpha;
    col = (cloudCol * cloudAlpha + col * a * invC) / max(cloudAlpha + a * invC, 0.0001);
    a = cloudAlpha + a * invC;

    outColor = col;
    outAlpha = clamp(a, 0.0, 0.62);
  } else {
    // Dark mode: nocturnal volumetric cloud deck catching faint moonlight + subtle
    // warm urban underglow scattering, keeping night contrast deep and legible.
    float fogAlpha = fogAmount * 0.28;
    vec3 fogCol = vec3(0.10, 0.14, 0.21);

    // Subtle warm sodium-amber underglow concentrated in denser low cloud bellies
    vec3 nightBase = vec3(0.11, 0.15, 0.22);
    vec3 moonRim = vec3(0.24, 0.30, 0.40);
    vec3 cityBounce = vec3(0.26, 0.20, 0.14);
    float bounceMask = smoothstep(0.25, 0.82, cloud) * (1.0 - litEdge * 0.6);
    vec3 cloudCol = mix(nightBase, moonRim, litEdge * 0.72) + cityBounce * bounceMask * 0.28;
    float cloudAlpha = cloudVis * mix(0.20, 0.36, u_cloudCoverage);

    vec3 col = fogCol;
    float a = fogAlpha;
    float invC = 1.0 - cloudAlpha;
    col = (cloudCol * cloudAlpha + col * a * invC) / max(cloudAlpha + a * invC, 0.0001);
    a = cloudAlpha + a * invC;

    outColor = col;
    outAlpha = clamp(a, 0.0, 0.48);
  }

  // Output premultiplied alpha for crisp WebGL canvas compositing
  gl_FragColor = vec4(outColor * outAlpha, outAlpha);
}
`;

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export interface VolumetricAtmosphereHandle {
  updateState: (next: VolumetricAtmosphereState) => void;
  setEnabled: (enabled: boolean) => void;
  cleanup: () => void;
}

export function attachVolumetricAtmosphereCanvas(
  map: any,
  initialState: VolumetricAtmosphereState,
  initialEnabled: boolean,
): VolumetricAtmosphereHandle | null {
  if (
    !map ||
    typeof map.getContainer !== "function" ||
    typeof map.getPixelOrigin !== "function" ||
    typeof window === "undefined"
  ) {
    return null;
  }

  const container = map.getContainer?.();
  if (!container) return null;

  const paneName = "adsbaoVolumetricAtmospherePane";
  let pane = map.getPane?.(paneName);
  if (!pane && typeof map.createPane === "function") {
    pane = map.createPane(paneName);
  }
  if (pane) {
    // Inside .leaflet-map-pane: above MapLibre base (200), terrain cast shadows (240),
    // and night traffic (250); below airport surfaces (360), runway guides, badges, and aircraft (600).
    pane.style.zIndex = "255";
    pane.style.pointerEvents = "none";
  }

  const canvas = document.createElement("canvas");
  canvas.className = "adsbao-volumetric-atmosphere";
  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  if (!pane) {
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.zIndex = "255";
  }
  canvas.style.pointerEvents = "none";
  canvas.style.opacity = initialEnabled ? "1" : "0";
  canvas.style.transition = "opacity 320ms ease";
  (pane || container).appendChild(canvas);

  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) {
    canvas.remove();
    return null;
  }

  const vert = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    canvas.remove();
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    canvas.remove();
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    canvas.remove();
    return null;
  }

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const loc = {
    pos: gl.getAttribLocation(program, "a_pos"),
    mercOrigin: gl.getUniformLocation(program, "u_mercOrigin"),
    mercSpan: gl.getUniformLocation(program, "u_mercSpan"),
    resolution: gl.getUniformLocation(program, "u_resolution"),
    time: gl.getUniformLocation(program, "u_time"),
    zoom: gl.getUniformLocation(program, "u_zoom"),
    isLight: gl.getUniformLocation(program, "u_isLight"),
    cloudCoverage: gl.getUniformLocation(program, "u_cloudCoverage"),
    fogDensity: gl.getUniformLocation(program, "u_fogDensity"),
    cloudZoomAlpha: gl.getUniformLocation(program, "u_cloudZoomAlpha"),
    fogZoomAlpha: gl.getUniformLocation(program, "u_fogZoomAlpha"),
    driftVel: gl.getUniformLocation(program, "u_driftVel"),
    sunDir: gl.getUniformLocation(program, "u_sunDir"),
    sunStrength: gl.getUniformLocation(program, "u_sunStrength"),
    shadowOffsetScale: gl.getUniformLocation(program, "u_shadowOffsetScale"),
  };

  let state = initialState;
  let enabled = initialEnabled;
  let stopped = false;
  let rafId = 0;
  let lastDrawMs = 0;
  let dirtyCamera = true;
  const startTimeMs = performance.now();
  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );

  let lastTransformX = Number.NaN;
  let lastTransformY = Number.NaN;

  const syncCanvasPosition = () => {
    if (!pane || typeof map.containerPointToLayerPoint !== "function") return;
    const origin = map.containerPointToLayerPoint([0, 0]);
    if (!origin || !Number.isFinite(origin.x) || !Number.isFinite(origin.y)) return;
    if (origin.x !== lastTransformX || origin.y !== lastTransformY) {
      lastTransformX = origin.x;
      lastTransformY = origin.y;
      canvas.style.transform = `translate3d(${origin.x}px, ${origin.y}px, 0)`;
    }
  };

  const syncSize = () => {
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    if (w < 16 || h < 16) return false;
    if (pane) {
      const cssW = `${w}px`;
      const cssH = `${h}px`;
      if (canvas.style.width !== cssW) canvas.style.width = cssW;
      if (canvas.style.height !== cssH) canvas.style.height = cssH;
    }
    // Render atmospheric clouds/fog at 0.75x CSS resolution (soft clouds have no
    // sharp edges, and half-pixel fill rate keeps GPU < 0.25ms even on 4K/Retina).
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.7;
    const tw = Math.max(1, Math.round(w * scale));
    const th = Math.max(1, Math.round(h * scale));
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
      gl.viewport(0, 0, tw, th);
    }
    syncCanvasPosition();
    return true;
  };

  const drawFrame = (nowMs: number) => {
    if (stopped || !enabled || document.visibilityState === "hidden") return;
    if (!syncSize()) return;

    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 10;
    const { cloudAlpha, fogAlpha } = resolveVolumetricZoomFactor(zoom);
    if (cloudAlpha < 0.005 && fogAlpha < 0.005) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }

    const worldSizePx = 256 * 2 ** zoom;
    const size = map.getSize?.();
    const wCss = size?.x || container.clientWidth || 1;
    const hCss = size?.y || container.clientHeight || 1;
    // Top-left viewport pixel in Leaflet's global projected CRS space
    const topLeftGlobal =
      typeof map.containerPointToLayerPoint === "function" &&
      typeof map.getPixelOrigin === "function"
        ? map.getPixelOrigin().add(map.containerPointToLayerPoint([0, 0]))
        : map.getPixelBounds?.()?.min;
    if (!topLeftGlobal) return;

    const mercOriginX = topLeftGlobal.x / worldSizePx;
    const mercOriginY = topLeftGlobal.y / worldSizePx;
    const mercSpanX = wCss / worldSizePx;
    const mercSpanY = hCss / worldSizePx;
    const elapsedSec = reducedMotion ? 0 : (nowMs - startTimeMs) / 1000;

    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.enableVertexAttribArray(loc.pos);
    gl.vertexAttribPointer(loc.pos, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(loc.mercOrigin, mercOriginX, mercOriginY);
    gl.uniform2f(loc.mercSpan, mercSpanX, mercSpanY);
    gl.uniform2f(loc.resolution, canvas.width, canvas.height);
    gl.uniform1f(loc.time, elapsedSec);
    gl.uniform1f(loc.zoom, zoom);
    gl.uniform1f(loc.isLight, state.theme === "light" ? 1.0 : 0.0);
    gl.uniform1f(loc.cloudCoverage, state.cloudCoverage);
    gl.uniform1f(loc.fogDensity, state.fogDensity);
    gl.uniform1f(loc.cloudZoomAlpha, cloudAlpha);
    gl.uniform1f(loc.fogZoomAlpha, fogAlpha);
    gl.uniform2f(loc.driftVel, state.driftVx, state.driftVy);
    gl.uniform2f(loc.sunDir, state.sunDirX, state.sunDirY);
    gl.uniform1f(loc.sunStrength, state.sunStrength);
    gl.uniform1f(loc.shadowOffsetScale, state.shadowOffsetScale);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    lastDrawMs = nowMs;
    dirtyCamera = false;
  };

  let cameraFlushQueued = false;
  const handleCameraChange = () => {
    dirtyCamera = true;
    if (cameraFlushQueued || stopped) return;
    cameraFlushQueued = true;
    queueMicrotask(() => {
      cameraFlushQueued = false;
      if (stopped || !enabled) return;
      syncCanvasPosition();
      drawFrame(performance.now());
    });
  };

  const loop = (nowMs: number) => {
    if (stopped) return;
    rafId = window.requestAnimationFrame(loop);
    if (!enabled || document.visibilityState === "hidden") return;
    if (dirtyCamera || (!reducedMotion && nowMs - lastDrawMs >= IDLE_FRAME_INTERVAL_MS)) {
      drawFrame(nowMs);
    }
  };

  map.on?.("move", handleCameraChange);
  map.on?.("zoom", handleCameraChange);
  map.on?.("moveend", handleCameraChange);
  map.on?.("zoomend", handleCameraChange);
  map.on?.("viewreset", handleCameraChange);
  map.on?.("resize", handleCameraChange);
  rafId = window.requestAnimationFrame(loop);

  return {
    updateState(next: VolumetricAtmosphereState) {
      state = next;
      dirtyCamera = true;
    },
    setEnabled(nextEnabled: boolean) {
      enabled = nextEnabled;
      canvas.style.opacity = nextEnabled ? "1" : "0";
      if (nextEnabled) {
        dirtyCamera = true;
      }
    },
    cleanup() {
      stopped = true;
      window.cancelAnimationFrame(rafId);
      map.off?.("move", handleCameraChange);
      map.off?.("zoom", handleCameraChange);
      map.off?.("moveend", handleCameraChange);
      map.off?.("zoomend", handleCameraChange);
      map.off?.("viewreset", handleCameraChange);
      map.off?.("resize", handleCameraChange);
      gl.deleteBuffer(posBuf);
      gl.deleteProgram(program);
      canvas.remove();
    },
  };
}
