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
import { subscribeMapInteractionGate } from "@/mechanisms/map/mapInteractionGate";

const NIGHT_TRAFFIC_FRAME_MS = 33; // ~30 fps idle cap — < 0.2 ms/frame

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
    // 1. Soft forward-throwing conical warm-white headlight beam (+X)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, cy - 1.3);
    ctx.lineTo(w - 2, cy - 8.2);
    ctx.quadraticCurveTo(w, cy, w - 2, cy + 8.2);
    ctx.lineTo(ox, cy + 1.3);
    ctx.closePath();
    const beamGrad = ctx.createLinearGradient(ox, cy, w - 2, cy);
    beamGrad.addColorStop(0, "rgba(255, 224, 132, 0.68)");
    beamGrad.addColorStop(0.35, "rgba(255, 194, 72, 0.32)");
    beamGrad.addColorStop(0.75, "rgba(245, 152, 34, 0.10)");
    beamGrad.addColorStop(1, "rgba(235, 132, 16, 0)");
    ctx.fillStyle = beamGrad;
    ctx.fill();
    ctx.restore();

    // 2. Crisp radial warm-white/amber bloom around lamp origin
    const haloGrad = ctx.createRadialGradient(ox + 1.5, cy, 0.5, ox + 1.5, cy, 8.2);
    haloGrad.addColorStop(0, "rgba(255, 244, 196, 0.96)");
    haloGrad.addColorStop(0.28, "rgba(255, 198, 72, 0.48)");
    haloGrad.addColorStop(0.65, "rgba(245, 148, 28, 0.12)");
    haloGrad.addColorStop(1, "rgba(235, 132, 16, 0)");
    ctx.fillStyle = haloGrad;
    ctx.fillRect(0, 0, w, h);
  } else {
    const ox = 34;
    // 1. Soft trailing ruby-red taillight wash (-X)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox, cy - 1.2);
    ctx.lineTo(4, cy - 6.8);
    ctx.quadraticCurveTo(1, cy, 4, cy + 6.8);
    ctx.lineTo(ox, cy + 1.2);
    ctx.closePath();
    const trailGrad = ctx.createLinearGradient(ox, cy, 4, cy);
    trailGrad.addColorStop(0, "rgba(255, 86, 52, 0.56)");
    trailGrad.addColorStop(0.4, "rgba(255, 58, 36, 0.24)");
    trailGrad.addColorStop(0.8, "rgba(225, 38, 26, 0.06)");
    trailGrad.addColorStop(1, "rgba(220, 32, 22, 0)");
    ctx.fillStyle = trailGrad;
    ctx.fill();
    ctx.restore();

    // 2. Tight crimson-amber lamp core
    const haloGrad = ctx.createRadialGradient(ox - 1.2, cy, 0.5, ox - 1.2, cy, 7.2);
    haloGrad.addColorStop(0, "rgba(255, 152, 114, 0.92)");
    haloGrad.addColorStop(0.3, "rgba(255, 72, 44, 0.42)");
    haloGrad.addColorStop(0.7, "rgba(225, 38, 26, 0.09)");
    haloGrad.addColorStop(1, "rgba(220, 32, 22, 0)");
    ctx.fillStyle = haloGrad;
    ctx.fillRect(0, 0, w, h);
  }

  return sprite;
}

function getViewportGlobalTopLeft(map: any): { x: number; y: number } | null {
  if (
    typeof map?.containerPointToLayerPoint === "function" &&
    typeof map?.getPixelOrigin === "function"
  ) {
    const pt = map.getPixelOrigin().add(map.containerPointToLayerPoint([0, 0]));
    return { x: pt.x, y: pt.y };
  }
  const min = map?.getPixelBounds?.()?.min;
  return min ? { x: min.x, y: min.y } : null;
}

export function attachNightHighwayTrafficCanvas(map: any, maplibreMap: any, theme: string) {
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

  const paneName = "adsbaoNightHighwayTrafficPane";
  let pane = map.getPane?.(paneName);
  if (!pane && typeof map.createPane === "function") {
    pane = map.createPane(paneName);
  }
  if (pane) {
    // Inside .leaflet-map-pane: above tilePane (200) and terrain shadows (240),
    // below volumetric clouds (255), runways (360), badges (420), and aircraft (600).
    pane.style.zIndex = "250";
    pane.style.pointerEvents = "none";
  }

  const canvas = document.createElement("canvas");
  canvas.className = "adsbao-night-highway-traffic";
  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  if (!pane) {
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.zIndex = "250";
  }
  canvas.style.pointerEvents = "none";
  canvas.style.opacity = "0";
  canvas.style.transition = "opacity 280ms ease";
  (pane || container).appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return null;
  }

  const headSprite = createDirectionalCarLightSprite("head");
  const tailSprite = createDirectionalCarLightSprite("tail");

  let polylines: HighwayPolyline[] = [];
  let particles: HighwayLightParticle[] = [];
  // Camera snapshot when `polylines` were extracted — lets us project every
  // particle accurately in world space DURING pan & zoom with zero blink-out!
  let captureZoom = 11;
  let captureTopLeft: { x: number; y: number } | null = null;
  let stopped = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let rebuildTimer = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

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

  const syncCanvasSize = () => {
    const w = container.clientWidth || 0;
    const h = container.clientHeight || 0;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (pane) {
      const cssW = `${w}px`;
      const cssH = `${h}px`;
      if (canvas.style.width !== cssW) canvas.style.width = cssW;
      if (canvas.style.height !== cssH) canvas.style.height = cssH;
    }
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    syncCanvasPosition();
  };

  const clearCanvas = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const rebuildTraffic = () => {
    if (stopped) return;
    syncCanvasSize();
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 11;
    if (zoom < 8.5) {
      polylines = [];
      particles = [];
      captureTopLeft = null;
      canvas.style.opacity = "0";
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
      const nextTopLeft = getViewportGlobalTopLeft(map);
      polylines = extractHighwayPolylinesFromFeatures(features || [], ([lng, lat]) => {
        const pt = map.latLngToContainerPoint([lat, lng]);
        return { x: pt.x, y: pt.y };
      });
      particles = spawnHighwayParticles(polylines, zoom);
      captureZoom = zoom;
      captureTopLeft = nextTopLeft;
      canvas.style.opacity = particles.length > 0 ? "1" : "0";
    } catch {
      polylines = [];
      particles = [];
      captureTopLeft = null;
      canvas.style.opacity = "0";
    }
  };

  const scheduleRebuild = (delayMs = 140) => {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(rebuildTraffic, delayMs);
  };

  const drawFrame = (nowMs: number, advanceParticles: boolean) => {
    if (stopped || document.visibilityState === "hidden" || particles.length === 0) {
      return;
    }
    syncCanvasPosition();
    const currentZoom = typeof map.getZoom === "function" ? map.getZoom() : captureZoom;
    if (currentZoom < 8.2) {
      clearCanvas();
      return;
    }
    const currentTopLeft = getViewportGlobalTopLeft(map);
    const scale = 2 ** (currentZoom - captureZoom);
    const offsetX =
      captureTopLeft && currentTopLeft
        ? captureTopLeft.x * scale - currentTopLeft.x
        : 0;
    const offsetY =
      captureTopLeft && currentTopLeft
        ? captureTopLeft.y * scale - currentTopLeft.y
        : 0;

    const elapsedMs = lastFrameMs > 0 ? nowMs - lastFrameMs : NIGHT_TRAFFIC_FRAME_MS;
    const dtSec = advanceParticles
      ? Math.min(0.12, Math.max(0.001, elapsedMs / 1000))
      : 0;
    if (advanceParticles) lastFrameMs = nowMs;

    const cssW = canvas.width / dpr;
    const cssH = canvas.height / dpr;
    // Dual-lane carriageway offset: separates opposing warm-white headlights &
    // ruby taillights onto distinct parallel lanes as zoom increases.
    const laneOffsetPx = Math.max(1.1, Math.min(3.2, (currentZoom - 8.5) * 0.45 + 1.1));
    const spriteZoomScale = Math.max(0.75, Math.min(1.25, 0.85 + (currentZoom - 10) * 0.08));

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.globalCompositeOperation = "lighter";

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const poly = polylines[p.polyIndex];
      if (!poly) continue;
      if (dtSec > 0) {
        advanceHighwayParticle(p, poly.totalLen, dtSec);
      }
      const pose = samplePolylinePose(poly, p.distancePx);
      const alpha = p.alpha * pose.edgeFade * particleSpawnFade(p);
      if (alpha <= 0.015) continue;

      const travelDx = pose.dx * p.direction;
      const travelDy = pose.dy * p.direction;
      // Right-hand lane normal in screen coords (+x right, +y down -> right of travel is (-dy, dx))
      const laneNx = -travelDy;
      const laneNy = travelDx;

      const screenX = pose.x * scale + offsetX + laneNx * laneOffsetPx;
      const screenY = pose.y * scale + offsetY + laneNy * laneOffsetPx;
      if (screenX < -32 || screenX > cssW + 32 || screenY < -32 || screenY > cssH + 32) {
        continue;
      }

      const drawW = p.streakLenPx * spriteZoomScale;
      const drawH = p.widthPx * spriteZoomScale;
      const anchorX = p.kind === "head" ? -drawW * (14 / 48) : -drawW * (34 / 48);

      // Direct setTransform avoids 240× ctx.save()/restore() state pushes per frame
      const cos = travelDx * dpr;
      const sin = travelDy * dpr;
      ctx.setTransform(cos, sin, -sin, cos, screenX * dpr, screenY * dpr);
      ctx.globalAlpha = alpha;
      ctx.drawImage(
        p.kind === "head" ? headSprite : tailSprite,
        anchorX,
        -drawH * 0.5,
        drawW,
        drawH,
      );
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  };

  // Keep traffic locked 1:1 to highways DURING pan & zoom without blinking out,
  // coalesced via microtask so move+zoom in the same tick draw strictly once.
  let cameraFlushQueued = false;
  const handleLiveCamera = () => {
    if (cameraFlushQueued || stopped) return;
    cameraFlushQueued = true;
    queueMicrotask(() => {
      cameraFlushQueued = false;
      if (stopped) return;
      syncCanvasPosition();
      drawFrame(performance.now(), false);
    });
  };

  const handleIdle = () => {
    if (particles.length === 0) {
      scheduleRebuild(80);
    }
  };

  const handleStyleData = () => {
    if (particles.length === 0) {
      scheduleRebuild(120);
    }
  };

  const handleResize = () => {
    syncCanvasSize();
    scheduleRebuild(120);
  };

  const renderLoop = (nowMs: number) => {
    if (stopped) return;
    rafId = window.requestAnimationFrame(renderLoop);
    if (document.visibilityState === "hidden" || particles.length === 0) {
      lastFrameMs = nowMs;
      return;
    }
    if (nowMs - lastFrameMs < NIGHT_TRAFFIC_FRAME_MS) return;
    drawFrame(nowMs, true);
  };

  const unsubscribeGate = subscribeMapInteractionGate(map, {
    onSettle: () => scheduleRebuild(90),
  });

  map.on?.("move", handleLiveCamera);
  map.on?.("zoom", handleLiveCamera);
  map.on?.("moveend", syncCanvasPosition);
  map.on?.("zoomend", syncCanvasPosition);
  map.on?.("viewreset", syncCanvasPosition);
  map.on?.("resize", handleResize);
  maplibreMap.on?.("idle", handleIdle);
  maplibreMap.on?.("styledata", handleStyleData);

  syncCanvasSize();
  scheduleRebuild(360);
  rafId = window.requestAnimationFrame(renderLoop);

  return () => {
    stopped = true;
    window.cancelAnimationFrame(rafId);
    window.clearTimeout(rebuildTimer);
    unsubscribeGate();
    map.off?.("move", handleLiveCamera);
    map.off?.("zoom", handleLiveCamera);
    map.off?.("moveend", syncCanvasPosition);
    map.off?.("zoomend", syncCanvasPosition);
    map.off?.("viewreset", syncCanvasPosition);
    map.off?.("resize", handleResize);
    maplibreMap.off?.("idle", handleIdle);
    maplibreMap.off?.("styledata", handleStyleData);
    canvas.remove();
  };
}
