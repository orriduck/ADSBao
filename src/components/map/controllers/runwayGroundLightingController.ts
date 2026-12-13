import { AIRPORT_MAP_PANES } from "@/config/airportMap";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import {
  NEARBY_RUNWAY_LIGHT_SCALE,
  STANDBY_RUNWAY_LIGHT_SCALE,
  STROBE_CYCLE_SEC,
  resolveRunwayLodWeights,
  runwayEdgeGapPx,
  smoothstep,
  strobeFlashEnvelope,
  type RunwayLampColor,
  type RunwayLightingScene,
} from "@/models/airport/runwayGroundLightingModel";

const STROBE_FRAME_MS = 40; // ~25 fps for smooth rabbit/REIL strobes — < 0.3 ms/frame
const LAMP_SPRITE_SIZE = 48;

type LampSpriteBank = Record<RunwayLampColor, HTMLCanvasElement>;

let cachedLampSprites: LampSpriteBank | null = null;

const LAMP_SPECTRA: Record<
  RunwayLampColor,
  { core: string; inner: string; mid: string; outer: string }
> = {
  white: {
    core: "rgba(255, 250, 232, 0.96)",
    inner: "rgba(255, 224, 152, 0.64)",
    mid: "rgba(255, 186, 84, 0.16)",
    outer: "rgba(255, 168, 56, 0)",
  },
  amber: {
    core: "rgba(255, 222, 118, 0.98)",
    inner: "rgba(255, 174, 24, 0.80)",
    mid: "rgba(235, 118, 8, 0.24)",
    outer: "rgba(210, 92, 0, 0)",
  },
  green: {
    core: "rgba(168, 255, 206, 0.98)",
    inner: "rgba(38, 236, 132, 0.82)",
    mid: "rgba(10, 184, 92, 0.24)",
    outer: "rgba(6, 142, 70, 0)",
  },
  red: {
    core: "rgba(255, 178, 168, 0.98)",
    inner: "rgba(255, 68, 56, 0.82)",
    mid: "rgba(220, 24, 20, 0.24)",
    outer: "rgba(185, 16, 16, 0)",
  },
  blue: {
    core: "rgba(176, 218, 255, 0.96)",
    inner: "rgba(56, 136, 255, 0.78)",
    mid: "rgba(22, 86, 224, 0.22)",
    outer: "rgba(14, 58, 186, 0)",
  },
  strobe: {
    core: "rgba(255, 255, 255, 1)",
    inner: "rgba(208, 234, 255, 0.84)",
    mid: "rgba(112, 184, 255, 0.28)",
    outer: "rgba(82, 154, 255, 0)",
  },
};

function createOpticalLampSprite(color: RunwayLampColor): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = LAMP_SPRITE_SIZE;
  canvas.height = LAMP_SPRITE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = LAMP_SPRITE_SIZE / 2;
  const spec = LAMP_SPECTRA[color];
  const grad = ctx.createRadialGradient(half, half, 0.4, half, half, half);
  grad.addColorStop(0, spec.core);
  grad.addColorStop(0.14, spec.core);
  grad.addColorStop(0.32, spec.inner);
  grad.addColorStop(0.62, spec.mid);
  grad.addColorStop(1, spec.outer);

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LAMP_SPRITE_SIZE, LAMP_SPRITE_SIZE);
  return canvas;
}

function getLampSprites(): LampSpriteBank {
  if (cachedLampSprites) return cachedLampSprites;
  cachedLampSprites = {
    white: createOpticalLampSprite("white"),
    amber: createOpticalLampSprite("amber"),
    green: createOpticalLampSprite("green"),
    red: createOpticalLampSprite("red"),
    blue: createOpticalLampSprite("blue"),
    strobe: createOpticalLampSprite("strobe"),
  };
  return cachedLampSprites;
}

export type RunwayGroundLightingHandle = {
  updateScene: (nextScene: RunwayLightingScene) => void;
  cleanup: () => void;
};

export function attachRunwayGroundLightingCanvas(
  map: any,
  initialScene: RunwayLightingScene,
): RunwayGroundLightingHandle | null {
  if (
    !map ||
    typeof map.getContainer !== "function" ||
    typeof map.latLngToContainerPoint !== "function" ||
    typeof window === "undefined"
  ) {
    return null;
  }

  const container = map.getContainer();
  if (!container) return null;

  const paneName = ensureAirportMapPane(map, AIRPORT_MAP_PANES.runwayLights);
  const pane = paneName ? map.getPane?.(paneName) : null;

  const canvas = document.createElement("canvas");
  canvas.className = "adsbao-runway-ground-lighting";
  canvas.style.position = "absolute";
  canvas.style.left = "0";
  canvas.style.top = "0";
  if (!pane) {
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.zIndex = String(AIRPORT_MAP_PANES.runwayLights.zIndex);
  }
  canvas.style.pointerEvents = "none";
  (pane || container).appendChild(canvas);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return null;
  }

  const sprites = getLampSprites();
  const reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
  );

  let scene = initialScene;
  let stopped = false;
  let rafId = 0;
  let lastStrobeDrawMs = 0;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let cssW = 0;
  let cssH = 0;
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
    if (w < 16 || h < 16) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = w;
    cssH = h;
    if (pane) {
      const styleW = `${w}px`;
      const styleH = `${h}px`;
      if (canvas.style.width !== styleW) canvas.style.width = styleW;
      if (canvas.style.height !== styleH) canvas.style.height = styleH;
    }
    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    syncCanvasPosition();
    return true;
  };

  const drawFrame = (nowMs: number) => {
    if (stopped || document.visibilityState === "hidden") return;
    if (!syncCanvasSize()) return;

    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 12;
    const cyclePhase = reducedMotion
      ? 0
      : ((nowMs / 1000) % STROBE_CYCLE_SEC) / STROBE_CYCLE_SEC;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    if (
      scene.ribbons.length === 0 &&
      scene.lamps.length === 0 &&
      scene.taxiways.length === 0
    ) {
      return;
    }

    ctx.globalCompositeOperation = "lighter";
    const margin = 48;

    // ------------------------------------------------------------------
    // Pass 1: Continuous Optical Runway Ribbons (Far -> Mid Zoom)
    // Seamless physical convergence: reads as a crisp warm luminous strip
    // from 30,000 ft and hands off cleanly to discrete HIRL bulbs closer in.
    // ------------------------------------------------------------------
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let i = 0; i < scene.ribbons.length; i += 1) {
      const r = scene.ribbons[i];
      const p1 = map.latLngToContainerPoint([r.startLat, r.startLon]);
      const p2 = map.latLngToContainerPoint([r.endLat, r.endLon]);

      const minX = Math.min(p1.x, p2.x);
      const maxX = Math.max(p1.x, p2.x);
      const minY = Math.min(p1.y, p2.y);
      const maxY = Math.max(p1.y, p2.y);
      if (
        maxX < -margin ||
        minX > cssW + margin ||
        maxY < -margin ||
        minY > cssH + margin
      ) {
        continue;
      }

      const edgeGap = runwayEdgeGapPx(r.widthMeters, r.midLat, zoom);
      const lod = resolveRunwayLodWeights(edgeGap, zoom);
      const roleScale = r.nearby
        ? NEARBY_RUNWAY_LIGHT_SCALE
        : r.inactive
          ? STANDBY_RUNWAY_LIGHT_SCALE
          : 1;
      const ribbonStrength = lod.ribbonAlpha * roleScale;

      if (ribbonStrength > 0.02) {
        const coreWidth = Math.max(1.25, Math.min(3.4, edgeGap * 0.42 + 0.9));
        const haloWidth = Math.max(coreWidth * 3.0, Math.min(13, edgeGap * 1.15 + 4.2));

        // Soft warm sodium-incandescent atmospheric bloom around runway corridor
        ctx.strokeStyle = "rgba(255, 198, 96, 0.24)";
        ctx.lineWidth = haloWidth;
        ctx.globalAlpha = ribbonStrength;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();

        // Crisp warm-white illuminated runway spine
        ctx.strokeStyle = "rgba(255, 244, 212, 0.86)";
        ctx.lineWidth = coreWidth;
        ctx.globalAlpha = ribbonStrength;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      // Delicate optical ALS lead-in axis glow on active landing ends (replaces
      // the old giant blurry yellow SVG wedge with a tight, realistic approach
      // lighting corridor that converges directly into the discrete ALS bars).
      if (!r.nearby && !r.inactive && lod.alsGlowAlpha > 0.02 && r.activeArrivalAxes.length > 0) {
        for (let a = 0; a < r.activeArrivalAxes.length; a += 1) {
          const axis = r.activeArrivalAxes[a];
          const thr = map.latLngToContainerPoint([axis.lat, axis.lon]);
          const tip = map.latLngToContainerPoint([axis.alsEndLat, axis.alsEndLon]);

          const lenPx = Math.hypot(tip.x - thr.x, tip.y - thr.y);
          if (lenPx < 2) continue;

          // Tight warm-white approach light bar corridor
          ctx.strokeStyle = "rgba(255, 232, 174, 0.30)";
          ctx.lineWidth = Math.max(3.6, Math.min(8.5, edgeGap * 0.65 + 2.4));
          ctx.globalAlpha = lod.alsGlowAlpha;
          ctx.beginPath();
          ctx.moveTo(thr.x, thr.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();

          ctx.strokeStyle = "rgba(255, 248, 224, 0.56)";
          ctx.lineWidth = Math.max(1.2, Math.min(2.2, edgeGap * 0.22 + 0.8));
          ctx.globalAlpha = lod.alsGlowAlpha;
          ctx.beginPath();
          ctx.moveTo(thr.x, thr.y);
          ctx.lineTo(tip.x, tip.y);
          ctx.stroke();

          // Emerald green threshold beacon accent visible even at regional zoom
          const greenSize = Math.max(8, Math.min(18, edgeGap * 1.4 + 7));
          ctx.globalAlpha = Math.min(0.82, lod.ribbonAlpha * 0.85);
          ctx.drawImage(
            sprites.green,
            thr.x - greenSize * 0.5,
            thr.y - greenSize * 0.5,
            greenSize,
            greenSize,
          );
        }
      }
    }

    // ------------------------------------------------------------------
    // Pass 2: Taxiway Lighting (Smooth fade-in z12.2 -> z13.3)
    // Soft cobalt-blue edge wash + crisp emerald-green centerline pinpoints.
    // ------------------------------------------------------------------
    const taxiwayAlpha = smoothstep(12.2, 13.3, zoom);
    if (taxiwayAlpha > 0.01 && scene.taxiways.length > 0) {
      // Soft blue edge halo along taxiways (single batched path)
      ctx.strokeStyle = "rgba(56, 138, 255, 0.42)";
      ctx.lineWidth = Math.max(1.8, Math.min(3.8, (zoom - 12.0) * 1.15 + 1.4));
      ctx.globalAlpha = taxiwayAlpha;
      ctx.beginPath();
      for (let i = 0; i < scene.taxiways.length; i += 1) {
        const path = scene.taxiways[i];
        const pts = path.points;
        if (pts.length < 2) continue;
        const first = map.latLngToContainerPoint([pts[0].lat, pts[0].lon]);
        ctx.moveTo(first.x, first.y);
        for (let j = 1; j < pts.length; j += 1) {
          const pt = map.latLngToContainerPoint([pts[j].lat, pts[j].lon]);
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.stroke();

      // Emerald-green taxiway centerline pinpoint lamps
      const taxiLampSize = Math.max(5.0, Math.min(8.4, (zoom - 12.2) * 1.6 + 5.0));
      const halfTaxi = taxiLampSize * 0.5;
      ctx.globalAlpha = taxiwayAlpha * 0.72;
      for (let i = 0; i < scene.taxiways.length; i += 1) {
        const lamps = scene.taxiways[i].centerlineLamps;
        for (let j = 0; j < lamps.length; j += 1) {
          const lamp = lamps[j];
          const pt = map.latLngToContainerPoint([lamp.lat, lamp.lon]);
          if (
            pt.x < -16 ||
            pt.x > cssW + 16 ||
            pt.y < -16 ||
            pt.y > cssH + 16
          ) {
            continue;
          }
          ctx.drawImage(
            sprites.green,
            pt.x - halfTaxi,
            pt.y - halfTaxi,
            taxiLampSize,
            taxiLampSize,
          );
        }
      }
    }

    // ------------------------------------------------------------------
    // Pass 3: Discrete Optical Lamp Fixtures (HIRL, Centerline, Threshold,
    // Endbar, ALS + Decision Bar, Sequenced Rabbit Strobes, REIL & PAPI)
    // ------------------------------------------------------------------
    const baseBulbPx = Math.max(5.4, Math.min(10.8, 5.2 + (zoom - 11.4) * 1.65));
    const worldSizePx = 256 * 2 ** zoom;
    const invMetersPerPxBase = worldSizePx / 40_075_016.686;
    const refLat = scene.ribbons[0]?.midLat ?? 0;
    const invCosRefLat = 1 / Math.max(0.15, Math.cos((refLat * Math.PI) / 180));

    for (let i = 0; i < scene.lamps.length; i += 1) {
      const lamp = scene.lamps[i];
      const edgeGap = lamp.widthMeters * invMetersPerPxBase * invCosRefLat;
      if (edgeGap < lamp.minEdgeGapPx) continue;

      const pt = map.latLngToContainerPoint([lamp.lat, lamp.lon]);
      if (
        pt.x < -margin ||
        pt.x > cssW + margin ||
        pt.y < -margin ||
        pt.y > cssH + margin
      ) {
        continue;
      }

      const lodAlpha = smoothstep(lamp.minEdgeGapPx, lamp.fullEdgeGapPx, edgeGap);
      if (lodAlpha <= 0.01) continue;

      let alpha = lamp.intensity * lodAlpha;
      if (lamp.nearby) {
        alpha *= NEARBY_RUNWAY_LIGHT_SCALE;
      } else if (lamp.inactive) {
        alpha *= STANDBY_RUNWAY_LIGHT_SCALE;
      }

      let spriteScale = lamp.sizeScale;
      if (lamp.strobePhase !== null) {
        const env = reducedMotion
          ? 0.55
          : strobeFlashEnvelope(cyclePhase, lamp.strobePhase);
        alpha *= env;
        spriteScale *= 0.72 + env * 0.62;
      }

      if (alpha <= 0.015) continue;

      const size = baseBulbPx * spriteScale;
      const half = size * 0.5;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.drawImage(sprites[lamp.color], pt.x - half, pt.y - half, size, size);
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    lastStrobeDrawMs = nowMs;
  };

  let cameraFlushQueued = false;
  const handleCamera = () => {
    if (cameraFlushQueued || stopped) return;
    cameraFlushQueued = true;
    queueMicrotask(() => {
      cameraFlushQueued = false;
      if (stopped) return;
      syncCanvasPosition();
      drawFrame(performance.now());
    });
  };

  const handleResize = () => {
    syncCanvasSize();
    drawFrame(performance.now());
  };

  const loop = (nowMs: number) => {
    if (stopped) return;
    rafId = window.requestAnimationFrame(loop);
    if (
      reducedMotion ||
      !scene.hasAnimatedStrobes ||
      document.visibilityState === "hidden"
    ) {
      return;
    }
    const zoom = typeof map.getZoom === "function" ? map.getZoom() : 10;
    if (zoom < 10.8) return;
    if (nowMs - lastStrobeDrawMs < STROBE_FRAME_MS) return;
    drawFrame(nowMs);
  };

  map.on?.("move", handleCamera);
  map.on?.("zoom", handleCamera);
  map.on?.("moveend", handleCamera);
  map.on?.("zoomend", handleCamera);
  map.on?.("viewreset", handleCamera);
  map.on?.("resize", handleResize);

  syncCanvasSize();
  drawFrame(performance.now());
  rafId = window.requestAnimationFrame(loop);

  return {
    updateScene(nextScene: RunwayLightingScene) {
      scene = nextScene;
      drawFrame(performance.now());
    },
    cleanup() {
      stopped = true;
      window.cancelAnimationFrame(rafId);
      map.off?.("move", handleCamera);
      map.off?.("zoom", handleCamera);
      map.off?.("moveend", handleCamera);
      map.off?.("zoomend", handleCamera);
      map.off?.("viewreset", handleCamera);
      map.off?.("resize", handleResize);
      canvas.remove();
    },
  };
}
