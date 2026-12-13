// Single-canvas aircraft renderer — the replacement for ~80 per-aircraft
// `AircraftPosition` DOM markers. All planes draw into ONE <canvas> in one loop,
// so N planes collapse to 1 composited layer and 0 React subtrees / 0 per-marker
// layout. The extrapolation source of truth is unchanged (src/utils/aircraftMotion).
//
// The canvas is an `L.Renderer` subclass so it inherits Leaflet's pan / zoom-anim
// / moveend plumbing for free (same base class as L.Canvas). We draw in LAYER
// coordinates (`latLngToLayerPoint`), which are pan-invariant within a zoom — the
// pane transform slides the canvas with the map, so a pan needs no redraw; only
// the throttled motion loop redraws to advance extrapolated positions.

import { useEffect, useRef } from "react";
import L from "leaflet";
import { useMapInstance } from "./MapContext";
import { subscribeAircraftMotionFrame } from "./aircraftMotionFrameLoop";
import {
  beginAircraftMotionState,
  calculateAircraftAttitude,
  calculateAircraftVisualPosition,
  peekAircraftDisplayedPosition,
  shouldAnimateAircraftVisualPosition,
  type AircraftAttitude,
} from "../../utils/aircraftMotion";
import { getAircraftIdentity } from "@/models/airport/airportContextUiModel";
import { ensureAirportMapPane } from "@/mechanisms/map/mapPane";
import {
  isMapInteracting,
  subscribeMapInteractionGate,
} from "@/mechanisms/map/mapInteractionGate";
import { AIRPORT_MAP_PANES } from "../../config/airportMap";
import {
  buildDrawList,
  pickAircraftAtPoint,
  type AircraftDrawDescriptor,
  type HitTestPoint,
} from "@/models/aircraft/aircraftCanvasModel";
import {
  aircraftLabelBox,
  drawAircraftGlyph,
  drawAircraftLabel,
  modelToneFor,
  type AircraftCanvasPalette,
} from "@/mechanisms/canvas/aircraftCanvasDraw";
import {
  resolveAircraftModelLook,
  type AircraftModelLook,
} from "@/models/aircraft/aircraftModelLook";
import { resolveRotorSpinRad } from "@/mechanisms/canvas/aircraftRotorSpin";
import type { SunPosition } from "@/models/airport/sunPositionModel";
import {
  pickVisibleMapLabels,
  shouldShowMapLabelsForZoom,
  type MapLabelBox,
} from "@/models/airport/mapLabelVisibility";
import {
  setSpriteRedrawCallback,
  aircraftSpriteCacheSize,
} from "@/mechanisms/canvas/aircraftSpriteCache";
import { recordAircraftCanvasFrame } from "@/mechanisms/canvas/aircraftCanvasPerfMonitor";
import { resolveAircraftCanvasDpr } from "@/mechanisms/canvas/aircraftCanvasResolution";
import {
  createAircraftSizer,
  resolveAircraftHitRadiusPx,
} from "@/models/aircraft/aircraftZoomSizeModel";
import {
  getAircraft3DMesh,
  getHelicopterRotorMounts,
  setAircraft3DMeshReadyCallback,
} from "@/mechanisms/webgl/aircraft3DMeshStore";
import {
  Aircraft3DRenderer,
  drawAircraft3DLights,
  type Aircraft3DRenderItem,
} from "@/mechanisms/webgl/aircraft3DRenderer";
import {
  drawFlatHeadlight,
  resolveHeadlightMode,
} from "@/mechanisms/canvas/aircraftHeadlight";

const ATTITUDE_TAU_S = 0.22; // critically-damped spring constant for heading/bank/pitch
const ALTITUDE_TAU_S = 0.45; // smooths 25-100ft baro quantization for shadow glide
const MOUSEMOVE_THROTTLE_MS = 60;

function stepCriticallyDampedScalar(
  value: number,
  velocity: number,
  target: number,
  tauS: number,
  dtS: number,
): { value: number; velocity: number } {
  if (dtS <= 0 || tauS <= 0) return { value: target, velocity: 0 };
  const omega = 2 / tauS;
  const d = value - target;
  const e = Math.exp(-omega * dtS);
  const c = velocity + omega * d;
  return {
    value: target + (d + c * dtS) * e,
    velocity: (velocity - omega * c * dtS) * e,
  };
}

// Per-layer motion cadence — native display rAF (0ms throttle = 60/120fps) at
// airport/approach zoom or when tracking a focal plane so aircraft glide with
// zero integer-ms frame skips.
function resolveMotionIntervalMs(map: any, isFocal: boolean) {
  if (isFocal) return 0;
  const zoom = typeof map?.getZoom === "function" ? map.getZoom() : 12;
  if (zoom >= 11) return 0;
  if (zoom >= 9) return 28;
  return 55;
}

function mapSizer(map: any) {
  const zoom = typeof map?.getZoom === "function" ? map.getZoom() : undefined;
  const lat = typeof map?.getCenter === "function" ? map.getCenter()?.lat : 0;
  return createAircraftSizer(zoom, lat);
}

function prefersCoarsePointer() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

function latLngFinite(lat: any, lon: any) {
  const a = Number(lat);
  const b = Number(lon);
  return Number.isFinite(a) && Number.isFinite(b) ? { lat: a, lon: b } : null;
}

interface AircraftCanvasSetData {
  aircraft: any[];
  selectedId: string;
  focalId: string;
  focalVisualPosition: { lat: number; lon: number } | null;
  focalVisualPositionRef: { current: { lat: number; lon: number } | null } | null;
  selectionActive: boolean;
  traceActive: boolean;
  showCallsigns: boolean;
  matchesFilters: (aircraft: any) => boolean;
  palette: AircraftCanvasPalette;
  isDark: boolean;
  reducedMotion: boolean;
  sun: SunPosition | null;
}

const AircraftCanvasRenderer = (L as any).Renderer.extend({
  _initContainer() {
    const wrap = document.createElement("div");
    wrap.classList.add("aircraft-canvas-layer-wrap");
    wrap.style.pointerEvents = "none";
    wrap.style.position = "absolute";

    const glCanvas = document.createElement("canvas");
    glCanvas.classList.add("aircraft-canvas-layer", "aircraft-3d-canvas-layer");
    glCanvas.style.position = "absolute";
    glCanvas.style.left = "0";
    glCanvas.style.top = "0";
    glCanvas.style.pointerEvents = "none";

    const canvas2d = document.createElement("canvas");
    canvas2d.classList.add("aircraft-canvas-layer");
    canvas2d.style.position = "absolute";
    canvas2d.style.left = "0";
    canvas2d.style.top = "0";
    canvas2d.style.pointerEvents = "none";

    wrap.appendChild(glCanvas);
    wrap.appendChild(canvas2d);

    this._container = wrap;
    this._glCanvas = glCanvas;
    this._canvas2d = canvas2d;
    this._ctx = canvas2d.getContext("2d");
    this._renderer3D = new Aircraft3DRenderer(glCanvas);
    this._dpr = resolveAircraftCanvasDpr(
      typeof window !== "undefined" ? window.devicePixelRatio : 1,
    );
    this._drawList = [] as AircraftDrawDescriptor[];
    this._motion = new Map();
    this._attitude = new Map();
    this._hitPoints = [];
    this._labelIds = new Set<string>();
    this._lastDraw = 0;
    this._lastZoomUpdateZoom = Number.NaN;
    this._lastZoomUpdateMs = 0;
    this._unsubGate = null;
    this._anyAnimating = false;
    this._renderRAF = 0;
  },

  _destroyContainer() {
    if (this._renderRAF) (L as any).Util.cancelAnimFrame(this._renderRAF);
    this._renderer3D?.dispose();
    this._renderer3D = null;
    if (this._container?.parentNode) {
      this._container.parentNode.removeChild(this._container);
    }
    this._ctx = null;
    this._canvas2d = null;
    this._glCanvas = null;
    this._container = null;
  },

  onAdd() {
    (L as any).Renderer.prototype.onAdd.call(this);
    setAircraft3DMeshReadyCallback(() => this._requestRender());
    this._unsubGate = subscribeMapInteractionGate(this._map, {
      onSettle: () => this._requestRender(),
    });
    this._startLoop();
  },

  onRemove() {
    this._stopLoop();
    this._unsubGate?.();
    this._unsubGate = null;
    setSpriteRedrawCallback(null);
    setAircraft3DMeshReadyCallback(null);
    this._destroyContainer();
  },

  // No path layers ride on this renderer.
  _updatePaths() {},

  // During continuous pinch / live zoom (before finger release), Leaflet's
  // default L.Renderer._onZoom() CSS-scales this._container by
  // 2^(currentZoom - startZoom), which blows aircraft glyphs and callsigns up
  // to huge sizes until zoomend. Redrawing at 1:1 scale on every live zoom
  // frame keeps every aircraft at its zoom-appropriate pixel size throughout
  // the gesture.
  _onZoom() {
    const map = this._map;
    if (!map || !map._loaded || !map._mapPane) return;
    if (map._animatingZoom) {
      (L as any).Renderer.prototype._onZoom.call(this);
      return;
    }
    this._lastZoomUpdateZoom = typeof map.getZoom === "function" ? map.getZoom() : Number.NaN;
    this._lastZoomUpdateMs =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    this._update();
  },

  _onZoomEnd() {
    const map = this._map;
    if (!map || !map._loaded || !map._mapPane) return;
    const nowPerf =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const currentZoom = typeof map.getZoom === "function" ? map.getZoom() : Number.NaN;
    // Continuous non-animated zoom (setZoomAround with animate:false) fires
    // `zoom` and `zoomend` synchronously in the exact same tick — skip the
    // duplicate full 2D+3D redraw when _onZoom already rendered this zoom.
    if (
      Number.isFinite(currentZoom) &&
      Number.isFinite(this._lastZoomUpdateZoom) &&
      Math.abs(currentZoom - this._lastZoomUpdateZoom) < 1e-4 &&
      nowPerf - this._lastZoomUpdateMs < 12
    ) {
      return;
    }
    this._update();
  },

  // Size the canvases to the padded view and translate the 2D context so we can
  // draw in layer-pixel coordinates. (Mirrors L.Canvas._update.)
  _update() {
    // Guard against a map that is mid-teardown / not yet laid out: a remount
    // race (e.g. the explorer-context split + realtime resubscribe churn) can
    // fire onAdd → _update against a map whose panes are gone, and the bare
    // super._update() then throws on `_mapPane._leaflet_pos`, crashing the whole
    // map subtree. Bail quietly; a later _update runs once the map settles.
    const map = this._map;
    if (!map || !map._loaded || !map._mapPane) return;
    if (map._animatingZoom && this._bounds) return;
    (L as any).Renderer.prototype._update.call(this);
    const b = this._bounds;
    const size = b.getSize();
    // DPR can change while this renderer stays mounted (responsive device
    // preview, browser zoom, or moving the window between displays). Re-read it
    // on every geometry update so the backing bitmap never remains at 1x on a
    // 2x/3x screen. Sprite-cache keys already include DPR.
    const dpr = resolveAircraftCanvasDpr(
      typeof window !== "undefined" ? window.devicePixelRatio : 1,
    );
    this._dpr = dpr;
    const wrap = this._container;
    const canvas2d = this._canvas2d;
    const glCanvas = this._glCanvas;
    (L as any).DomUtil.setPosition(wrap, b.min);
    const widthCss = `${size.x}px`;
    const heightCss = `${size.y}px`;
    if (wrap.style.width !== widthCss) wrap.style.width = widthCss;
    if (wrap.style.height !== heightCss) wrap.style.height = heightCss;

    const pxW = Math.round(dpr * size.x);
    const pxH = Math.round(dpr * size.y);
    if (canvas2d.width !== pxW || canvas2d.height !== pxH) {
      canvas2d.width = pxW;
      canvas2d.height = pxH;
      canvas2d.style.width = widthCss;
      canvas2d.style.height = heightCss;
    }

    if (glCanvas && (glCanvas.width !== pxW || glCanvas.height !== pxH)) {
      glCanvas.width = pxW;
      glCanvas.height = pxH;
      glCanvas.style.width = widthCss;
      glCanvas.style.height = heightCss;
    }

    const ctx = this._ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(-b.min.x, -b.min.y);
    this._render(Date.now());
  },

  _hasFocal() {
    return Boolean(this._focalId) || Boolean(this._selectedId);
  },

  _startLoop() {
    if (this._unsub) return;
    this._unsub = subscribeAircraftMotionFrame((now: number) => {
      const keep = this._frame(now);
      if (!keep) this._unsub = null;
      return keep;
    });
  },

  _stopLoop() {
    this._unsub?.();
    this._unsub = null;
  },

  _frame(now: number) {
    if (
      now - this._lastDraw <
      resolveMotionIntervalMs(this._map, this._hasFocal())
    ) {
      return this._anyAnimating;
    }
    this._render(now);
    return this._anyAnimating;
  },

  // Immediate redraw outside the throttle (sprite loaded, fresh data) — deduped
  // to one per animation frame so WS ticks / sprite loads can't storm it.
  _requestRender() {
    if (this._renderRAF || !this._map) return;
    this._renderRAF = (L as any).Util.requestAnimFrame(() => {
      this._renderRAF = 0;
      this._render(Date.now());
    });
  },

  _easeAttitude(
    id: string,
    target: AircraftAttitude,
    targetAltitudeFt: number,
    now: number,
    reducedMotion: boolean,
  ): AircraftAttitude & { altitudeFt: number } {
    const prev = this._attitude.get(id);
    if (!prev || reducedMotion) {
      const next = {
        headingDeg: target.headingDeg,
        headingVel: 0,
        bankDeg: reducedMotion ? 0 : target.bankDeg,
        bankVel: 0,
        pitchDeg: reducedMotion ? 0 : target.pitchDeg,
        pitchVel: 0,
        altitudeFt: targetAltitudeFt,
        altitudeVel: 0,
        lastMs: now,
      };
      this._attitude.set(id, next);
      return next;
    }
    const dtS = Math.min(0.25, Math.max(0, (now - prev.lastMs) / 1000));

    // Unwrap heading onto the shortest signed arc from prev.headingDeg so the
    // 2nd-order spring never crosses the 0/360 seam the wrong way.
    const dHeading = ((target.headingDeg - prev.headingDeg + 540) % 360) - 180;
    const unwrappedTargetHeading = prev.headingDeg + dHeading;
    const steppedHeading =
      Math.abs(dHeading) < 0.15 && Math.abs(prev.headingVel || 0) < 0.2
        ? { value: target.headingDeg, velocity: 0 }
        : stepCriticallyDampedScalar(
            prev.headingDeg,
            prev.headingVel || 0,
            unwrappedTargetHeading,
            ATTITUDE_TAU_S,
            dtS,
          );
    const headingDeg = ((steppedHeading.value % 360) + 360) % 360;

    const steppedBank =
      Math.abs(target.bankDeg - prev.bankDeg) < 0.15 &&
      Math.abs(prev.bankVel || 0) < 0.2
        ? { value: target.bankDeg, velocity: 0 }
        : stepCriticallyDampedScalar(
            prev.bankDeg,
            prev.bankVel || 0,
            target.bankDeg,
            ATTITUDE_TAU_S,
            dtS,
          );

    const steppedPitch =
      Math.abs(target.pitchDeg - prev.pitchDeg) < 0.12 &&
      Math.abs(prev.pitchVel || 0) < 0.15
        ? { value: target.pitchDeg, velocity: 0 }
        : stepCriticallyDampedScalar(
            prev.pitchDeg,
            prev.pitchVel || 0,
            target.pitchDeg,
            ATTITUDE_TAU_S,
            dtS,
          );

    const prevAlt = Number.isFinite(prev.altitudeFt)
      ? prev.altitudeFt
      : targetAltitudeFt;
    const steppedAlt =
      Math.abs(targetAltitudeFt - prevAlt) < 2 &&
      Math.abs(prev.altitudeVel || 0) < 2
        ? { value: targetAltitudeFt, velocity: 0 }
        : stepCriticallyDampedScalar(
            prevAlt,
            prev.altitudeVel || 0,
            targetAltitudeFt,
            ALTITUDE_TAU_S,
            dtS,
          );

    const next = {
      headingDeg,
      headingVel: steppedHeading.velocity,
      bankDeg: steppedBank.value,
      bankVel: steppedBank.velocity,
      pitchDeg: steppedPitch.value,
      pitchVel: steppedPitch.velocity,
      altitudeFt: steppedAlt.value,
      altitudeVel: steppedAlt.velocity,
      lastMs: now,
    };
    this._attitude.set(id, next);
    return next;
  },

  _render(now: number) {
    const ctx = this._ctx;
    const b = this._bounds;
    const map = this._map;
    if (!ctx || !b || !map || map._animatingZoom) return;
    const t0 =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const size = b.getSize();
    ctx.clearRect(b.min.x, b.min.y, size.x, size.y);

    const zoom = typeof map.getZoom === "function" ? map.getZoom() : undefined;
    const palette: AircraftCanvasPalette = this._palette;
    const sun: SunPosition | null = this._sun ?? null;
    const look: AircraftModelLook = resolveAircraftModelLook(
      Boolean(this._isDark),
      sun?.azimuthDeg ?? null,
      sun?.elevationDeg ?? null,
    );
    const reducedMotion = Boolean(this._reducedMotion);
    const dpr = this._dpr;
    const renderer3D: Aircraft3DRenderer | null = this._renderer3D;
    const use3D = Boolean(renderer3D?.available);
    const sizeFor = mapSizer(map);
    const rotorSpinRad = resolveRotorSpinRad(now);
    const items3D: Aircraft3DRenderItem[] = [];
    const hitPoints: { id: string; x: number; y: number }[] = [];
    const showTrafficLabels = shouldShowMapLabelsForZoom(zoom);
    const interacting = isMapInteracting(map);
    const previousLabelIds: Set<string> = this._labelIds;
    const reuseInteractionLabels = interacting && previousLabelIds.size > 0;
    const labels: {
      d: AircraftDrawDescriptor;
      x: number;
      y: number;
      sizePx: number;
      box: MapLabelBox;
      priority: number;
    }[] = [];
    const fastInteractionLabels: {
      d: AircraftDrawDescriptor;
      x: number;
      y: number;
      sizePx: number;
    }[] = [];
    let anyAnimating = false;
    let drawn = 0;
    const focalVisualPosition = latLngFinite(
      this._focalVisualPositionRef?.current?.lat ?? this._focalVisualPosition?.lat,
      this._focalVisualPositionRef?.current?.lon ?? this._focalVisualPosition?.lon,
    );

    for (let i = 0; i < this._drawList.length; i += 1) {
      const d: AircraftDrawDescriptor = this._drawList[i];
      const motion = this._motion.get(d.id);
      if (!motion) continue;
      const animating = shouldAnimateAircraftVisualPosition(motion, now);
      // Always advance the eased position (cheap; keeps off-screen planes
      // correct when they re-enter); peek when fully settled to avoid resetting
      // lastStepMs needlessly.
      const displayedPosition = animating
        ? calculateAircraftVisualPosition(motion, now, zoom)
        : peekAircraftDisplayedPosition(motion);
      const pos = d.id === this._focalId && focalVisualPosition
        ? focalVisualPosition
        : displayedPosition;
      if (!pos) continue;
      const lp = map.latLngToLayerPoint([pos.lat, pos.lon]);
      if (!b.contains(lp)) {
        if (animating) anyAnimating = true;
        continue;
      }

      const sizePx = sizeFor(d.extentM);
      const onGround = Boolean(motion?.onGround);
      const rawAltitudeFt = onGround ? 0 : Number(motion?.altitude ?? 0) || 0;
      const targetAttitude = calculateAircraftAttitude(motion, now);
      const attitude = this._easeAttitude(
        d.id,
        {
          headingDeg: Number.isFinite(targetAttitude.headingDeg)
            ? targetAttitude.headingDeg
            : d.headingDeg,
          bankDeg: targetAttitude.bankDeg,
          pitchDeg: targetAttitude.pitchDeg,
        },
        rawAltitudeFt,
        now,
        reducedMotion,
      );

      const altitudeFt = onGround ? 0 : Math.max(0, attitude.altitudeFt);
      const isHelicopter =
        d.kind === "silhouette" &&
        Boolean(getHelicopterRotorMounts(d.iconName));
      const rotorSpinning = !reducedMotion && !onGround && isHelicopter;
      // Keep helicopter rotors turning smoothly even while hovering.
      if (rotorSpinning) anyAnimating = true;

      let renderedIn3D = false;
      if (use3D && d.kind === "silhouette") {
        const iconName = d.iconName || "unidentified";
        const mesh = getAircraft3DMesh(iconName);
        if (mesh) {
          const item3D: Aircraft3DRenderItem = {
            id: d.id,
            iconName,
            mesh,
            x: lp.x - b.min.x,
            y: lp.y - b.min.y,
            sizePx,
            headingDeg: attitude.headingDeg,
            bankDeg: attitude.bankDeg,
            pitchDeg: attitude.pitchDeg,
            tone: modelToneFor(d),
            opacity: d.opacity,
            onGround,
            altitudeFt,
            selected: Boolean(d.selected || d.focal),
            spinning: rotorSpinning,
          };
          items3D.push(item3D);
          drawAircraft3DLights(
            ctx,
            item3D,
            lp.x,
            lp.y,
            look,
            Number(motion?.velocity ?? 0) || 0,
            now,
            reducedMotion,
            isHelicopter,
          );
          renderedIn3D = true;
        }
      }

      if (!renderedIn3D) {
        const headlightMode =
          d.kind === "silhouette"
            ? resolveHeadlightMode({
                onGround,
                altitudeFt,
                speedKt: Number(motion?.velocity ?? 0) || 0,
              })
            : null;
        if (headlightMode) {
          drawFlatHeadlight(
            ctx,
            headlightMode,
            look.dark,
            lp.x,
            lp.y,
            attitude.headingDeg,
            sizePx,
            d.opacity,
          );
        }
        drawAircraftGlyph(
          ctx,
          d,
          lp.x,
          lp.y,
          attitude.headingDeg,
          look,
          dpr,
          sizePx,
          rotorSpinning ? rotorSpinRad : null,
          { sun, altitudeFt, onGround },
        );
      }
      const pinnedLabel = d.selected || d.focal;
      if (d.label && d.showLabel && (pinnedLabel || showTrafficLabels)) {
        if (reuseInteractionLabels) {
          if (pinnedLabel || previousLabelIds.has(d.id)) {
            fastInteractionLabels.push({ d, x: lp.x, y: lp.y, sizePx });
          }
        } else {
          labels.push({
            d,
            x: lp.x,
            y: lp.y,
            sizePx,
            box: aircraftLabelBox(ctx, d, lp.x, lp.y, palette, sizePx),
            priority: pinnedLabel ? 2 : previousLabelIds.has(d.id) ? 1 : 0,
          });
        }
      }
      drawn += 1;
      if (animating) anyAnimating = true;
      const cp = map.layerPointToContainerPoint(lp);
      hitPoints.push({ id: d.id, x: cp.x, y: cp.y });
    }

    if (reuseInteractionLabels) {
      for (const label of fastInteractionLabels) {
        drawAircraftLabel(ctx, label.d, label.x, label.y, palette, label.sizePx);
      }
    } else {
      const labelIds = new Set<string>();
      for (const label of pickVisibleMapLabels(labels)) {
        drawAircraftLabel(ctx, label.d, label.x, label.y, palette, label.sizePx);
        labelIds.add(label.d.id);
      }
      this._labelIds = labelIds;
    }

    if (use3D && renderer3D) {
      renderer3D.render(items3D, size.x, size.y, now, look, sun, interacting);
    }

    this._hitPoints = hitPoints;
    this._anyAnimating = anyAnimating;
    this._lastDraw = now;
    if (anyAnimating) this._startLoop();
    recordAircraftCanvasFrame({
      drawMs:
        (typeof performance !== "undefined" ? performance.now() : Date.now()) -
        t0,
      drawn,
      intervalMs: resolveMotionIntervalMs(map, this._hasFocal()),
      spriteCacheSize: aircraftSpriteCacheSize(),
    });
  },

  setData(data: AircraftCanvasSetData) {
    this._selectedId = data.selectedId;
    this._focalId = data.focalId;
    this._focalVisualPosition = latLngFinite(
      data.focalVisualPosition?.lat,
      data.focalVisualPosition?.lon,
    );
    this._focalVisualPositionRef = data.focalVisualPositionRef;
    this._palette = data.palette;
    this._isDark = data.isDark;
    this._reducedMotion = data.reducedMotion;
    this._sun = data.sun;
    this._drawList = buildDrawList(data.aircraft, {
      selectedId: data.selectedId,
      focalId: data.focalId,
      selectionActive: data.selectionActive,
      traceActive: data.traceActive,
      showCallsigns: data.showCallsigns,
      matchesFilters: data.matchesFilters,
    });

    const now = Date.now();
    const nextMotion = new Map();
    const liveIds = new Set<string>();
    for (const ac of data.aircraft || []) {
      const id = getAircraftIdentity(ac);
      if (!id || !latLngFinite(ac?.lat, ac?.lon)) continue;
      liveIds.add(id);
      // Carry the previous motion state (displayed position + easing clock) so
      // a new fix only moves the anchor — the marker never teleports and the
      // critically-damped easing stays continuous across data updates.
      const prevState = this._motion.get(id);
      nextMotion.set(id, beginAircraftMotionState(ac, now, prevState));
    }
    this._motion = nextMotion;
    for (const id of Array.from(this._attitude.keys()) as string[]) {
      if (!liveIds.has(id)) this._attitude.delete(id);
    }
    this._anyAnimating = nextMotion.size > 0;
    this._startLoop();
    this._requestRender();
  },

  // Nearest drawn plane to a container-space point, recomputed against current
  // positions so it matches what's on screen even between throttled draws.
  hitTest(containerPoint: any) {
    if (!this._map) return null;
    const sizeFor = mapSizer(this._map);
    const coarse = prefersCoarsePointer();
    const points: HitTestPoint[] = [];
    for (let i = 0; i < this._drawList.length; i += 1) {
      const d: AircraftDrawDescriptor = this._drawList[i];
      const motion = this._motion.get(d.id);
      if (!motion) continue;
      // Read-only: hit testing must never advance the easing.
      const displayedPosition = peekAircraftDisplayedPosition(motion);
      const focalVisualPosition = latLngFinite(
        this._focalVisualPositionRef?.current?.lat ?? this._focalVisualPosition?.lat,
        this._focalVisualPositionRef?.current?.lon ?? this._focalVisualPosition?.lon,
      );
      const pos = d.id === this._focalId && focalVisualPosition
        ? focalVisualPosition
        : displayedPosition;
      if (!pos) continue;
      const cp = this._map.latLngToContainerPoint([pos.lat, pos.lon]);
      points.push({
        id: d.id,
        x: cp.x,
        y: cp.y,
        radius: resolveAircraftHitRadiusPx(sizeFor(d.extentM), coarse),
      });
    }
    return pickAircraftAtPoint(points, containerPoint.x, containerPoint.y, 0);
  },
});

function resolveAircraftCanvasPalette(
  map: any,
  theme: string,
): AircraftCanvasPalette {
  const dark = theme !== "light";
  let read = (_name: string, fallback: string) => fallback;
  try {
    const styles = getComputedStyle(map.getContainer());
    read = (name, fallback) =>
      styles.getPropertyValue(name).trim() || fallback;
  } catch {
    /* keep fallbacks */
  }
  return {
    departure: read("--aircraft-departure", dark ? "#e5e5ea" : "#242426"),
    arrival: read("--aircraft-arrival", dark ? "#e5e5ea" : "#242426"),
    unknown: read("--aircraft-unknown", dark ? "#e5e5ea" : "#242426"),
    ground: read("--aircraft-ground", dark ? "#8e8e93" : "#6e6e73"),
    // Focal target uses crisp neutral monochrome signal; selected stays neutral.
    focal: read("--aviation-live-signal", dark ? "#f5f5f7" : "#111111"),
    selected: read("--atc-signal-secondary", dark ? "#f5f5f7" : "#111111"),
    labelGlow: read(
      "--map-label-glow",
      dark ? "rgba(0,0,0,0.72)" : "rgba(255,255,255,0.82)",
    ),
    monoFont: read(
      "--font-mono",
      '"Figtree", "Noto Sans SC", system-ui, sans-serif',
    ),
    labelWeight: read("--weight-regular", "500"),
  };
}

export interface AircraftCanvasLayerProps {
  aircraft: any[];
  theme?: string;
  selectedAircraftId?: string;
  focalAircraftId?: string;
  focalVisualPosition?: { lat: number; lon: number } | null;
  focalVisualPositionRef?: { current: { lat: number; lon: number } | null } | null;
  selectionActive?: boolean;
  traceActive?: boolean;
  showCallsigns?: boolean;
  matchesFilters: (aircraft: any) => boolean;
  hitTestRef?: { current: ((containerPoint: any) => string | null) | null };
  sun?: SunPosition | null;
}

export default function AircraftCanvasLayer({
  aircraft,
  theme = "dark",
  selectedAircraftId = "",
  focalAircraftId = "",
  focalVisualPosition = null,
  focalVisualPositionRef = null,
  selectionActive = false,
  traceActive = false,
  showCallsigns = true,
  matchesFilters,
  hitTestRef,
  sun = null,
}: AircraftCanvasLayerProps) {
  const map = useMapInstance();
  const rendererRef = useRef<any>(null);

  // Create the renderer once per map.
  useEffect(() => {
    if (!map || typeof map.getContainer !== "function") return undefined;
    const paneName = ensureAirportMapPane(map, AIRPORT_MAP_PANES.aircraft);
    const renderer = new (AircraftCanvasRenderer as any)({
      pane: paneName,
      padding: 0.12,
    });
    renderer.addTo(map);
    rendererRef.current = renderer;
    setSpriteRedrawCallback(() => renderer._requestRender());
    if (hitTestRef) {
      hitTestRef.current = (cp: any) => renderer.hitTest(cp);
    }

    const container = map.getContainer();
    let lastMove = 0;
    const onMouseMove = (event: MouseEvent) => {
      const t =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (t - lastMove < MOUSEMOVE_THROTTLE_MS) return;
      lastMove = t;
      const rect = container.getBoundingClientRect();
      const hit = renderer.hitTest(
        (L as any).point(event.clientX - rect.left, event.clientY - rect.top),
      );
      container.style.cursor = hit ? "pointer" : "";
    };
    container.addEventListener("mousemove", onMouseMove);

    return () => {
      container.removeEventListener("mousemove", onMouseMove);
      container.style.cursor = "";
      if (hitTestRef) hitTestRef.current = null;
      setSpriteRedrawCallback(null);
      renderer.remove();
      rendererRef.current = null;
    };
  }, [map, hitTestRef]);

  // Push data on every prop change.
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer || !map) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setData({
      aircraft,
      selectedId: selectedAircraftId,
      focalId: focalAircraftId,
      focalVisualPosition,
      focalVisualPositionRef,
      selectionActive,
      traceActive,
      showCallsigns,
      matchesFilters,
      palette: resolveAircraftCanvasPalette(map, theme),
      isDark: theme !== "light",
      reducedMotion,
      sun,
    });
  }, [
    map,
    aircraft,
    theme,
    selectedAircraftId,
    focalAircraftId,
    focalVisualPosition,
    focalVisualPositionRef,
    selectionActive,
    traceActive,
    showCallsigns,
    matchesFilters,
    sun,
  ]);

  return null;
}
