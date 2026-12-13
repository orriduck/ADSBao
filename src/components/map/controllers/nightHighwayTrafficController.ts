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
