// Sprite cache for the 2D canvas aircraft glyphs (the WebGL airframes cover
// most planes; these draw while a model loads, without WebGL, and for the
// slow-traffic dot).
//
// Each silhouette SVG is rasterised once and baked into a white painted-model
// sprite: a soft height map from the blurred alpha gives per-pixel normals,
// lit by the screen-fixed key light for the sprite's light bucket, over a soft
// cast shadow. The per-frame draw is a plain `drawImage` with
// NO canvas shadow state or gradients.
//
// Sprites are keyed by (src, look, tone, selected, size, dpr, light bucket)
// and built lazily; until an SVG loads the caller draws the arrow instead.

import { boxBlur } from "../../../utils/boxBlur";
import { clamp, toRadians } from "../../../utils/math";
import {
  halfVector,
  resolveAircraftCastShadowPx,
  resolveAircraftShadow,
  rgbCss,
  shadeForNormal,
  shadeRgb,
  spriteHeadingForBucket,
  type AircraftModelLook,
  type AircraftModelTone,
  type Vec3,
} from "./aircraftModelLook";

const SHADOW_BLUR_PX = 1.6;
const MAX_SPRITES = 640;
const DOT_RADIUS_PX = 3.5;

export interface AircraftSprite {
  canvas: HTMLCanvasElement;
  /** CSS-pixel size of the (square, padded) sprite; draw it centred at this size. */
  sizeCss: number;
}

const readyImages = new Map<string, HTMLImageElement>();
const pendingImages = new Set<string>();
const failedImages = new Set<string>();
const sprites = new Map<string, AircraftSprite>();

let redrawCallback: (() => void) | null = null;

/** The layer registers a callback so a late-loading SVG can trigger a repaint. */
export function setSpriteRedrawCallback(cb: (() => void) | null) {
  redrawCallback = cb;
}

function ensureImage(src: string): HTMLImageElement | null {
  const ready = readyImages.get(src);
  if (ready) return ready;
  if (pendingImages.has(src) || failedImages.has(src)) return null;
  if (typeof Image === "undefined") return null;
  pendingImages.add(src);
  const img = new Image();
  img.decoding = "async";
  img.onload = () => {
    pendingImages.delete(src);
    readyImages.set(src, img);
    redrawCallback?.();
  };
  img.onerror = () => {
    pendingImages.delete(src);
    failedImages.add(src);
  };
  img.src = src;
  return null;
}

/** Least-recently-used lookup: a hit moves the sprite to the young end. */
function recall(key: string) {
  const sprite = sprites.get(key);
  if (sprite) {
    sprites.delete(key);
    sprites.set(key, sprite);
  }
  return sprite;
}

function remember(key: string, sprite: AircraftSprite) {
  if (sprites.size >= MAX_SPRITES) {
    const oldest = sprites.keys().next().value;
    if (oldest !== undefined) sprites.delete(oldest);
  }
  sprites.set(key, sprite);
  return sprite;
}

function shadeGlyph(
  glyph: HTMLCanvasElement,
  look: AircraftModelLook,
  tone: AircraftModelTone,
  headingDeg: number,
) {
  const w = glyph.width;
  const h = glyph.height;
  const gctx = glyph.getContext("2d");
  if (!gctx) return glyph;
  const image = gctx.getImageData(0, 0, w, h);
  const px = image.data;
  const alpha = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) alpha[i] = px[i * 4 + 3] / 255;
  const r = Math.max(1, Math.round(w * 0.035));
  const height = boxBlur(boxBlur(alpha, w, h, r), w, h, r);

  // Sprite-local light: the sprite is drawn rotated clockwise by the heading.
  const hr = toRadians(headingDeg);
  const cos = Math.cos(hr);
  const sin = Math.sin(hr);
  const [lx, ly, lz] = look.lightDir;
  const light: Vec3 = [lx * cos - ly * sin, lx * sin + ly * cos, lz];
  const half = halfVector(light);
  const lightLen = Math.hypot(light[0], light[1]) || 1;
  const slope = r * 1.6;

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (px[i * 4 + 3] === 0) continue;
      const xl = Math.max(0, x - 1);
      const xr = Math.min(w - 1, x + 1);
      const yu = Math.max(0, y - 1);
      const yd = Math.min(h - 1, y + 1);
      // Image rows grow downwards; the light uses y up.
      const nx = -(height[y * w + xr] - height[y * w + xl]) * slope;
      const ny = (height[yd * w + x] - height[yu * w + x]) * slope;
      const fx = x / w - 0.5;
      const fy = 0.5 - y / h;
      const falloff = ((fx * light[0] + fy * light[1]) / lightLen) * 2 * look.gradient;
      const shade = clamp(shadeForNormal(look, [nx, ny, 1], light, half) + falloff, look.floor, 1.08);
      const [cr, cg, cb] = shadeRgb(look, tone, shade);
      px[i * 4] = Math.round(cr * 255);
      px[i * 4 + 1] = Math.round(cg * 255);
      px[i * 4 + 2] = Math.round(cb * 255);
    }
  }
  gctx.putImageData(image, 0, 0);
  return glyph;
}

function buildSilhouetteSprite(
  img: HTMLImageElement,
  look: AircraftModelLook,
  tone: AircraftModelTone,
  selected: boolean,
  sizePx: number,
  dpr: number,
  headingDeg: number,
): AircraftSprite {
  const glyph = document.createElement("canvas");
  glyph.width = Math.max(1, Math.round(sizePx * dpr));
  glyph.height = glyph.width;
  glyph.getContext("2d", { willReadFrequently: true })?.drawImage(
    img,
    0,
    0,
    glyph.width,
    glyph.height,
  );

  const style = resolveAircraftShadow(look, selected);
  const cast = resolveAircraftCastShadowPx(0, tone === "ground");
  const ox = cast.x * style.lift;
  const oy = cast.y * style.lift;
  const hr = toRadians(headingDeg);
  // Screen-space shadow offset (y down) expressed in the rotated sprite frame.
  const sx = ox * Math.cos(hr) + oy * Math.sin(hr);
  const sy = -ox * Math.sin(hr) + oy * Math.cos(hr);
  const blur = SHADOW_BLUR_PX + style.spreadPx;
  const pad = Math.ceil(Math.hypot(sx, sy) + blur * 1.5 + 1);
  const sizeCss = sizePx + pad * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sizeCss * dpr));
  canvas.height = canvas.width;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    ctx.save();
    ctx.shadowColor = rgbCss([0, 0, 0], Math.min(1, style.alpha + style.spreadAlpha));
    ctx.shadowBlur = blur * dpr;
    ctx.shadowOffsetX = sx * dpr;
    ctx.shadowOffsetY = sy * dpr;
    // Shadow from the raw glyph; the glyph itself is hidden under the body.
    ctx.drawImage(glyph, pad, pad, sizePx, sizePx);
    ctx.restore();
    ctx.drawImage(shadeGlyph(glyph, look, tone, headingDeg), pad, pad, sizePx, sizePx);
  }
  return { canvas, sizeCss };
}

/**
 * White painted-model sprite for a silhouette, lit for the given light bucket,
 * or `null` if its SVG has not loaded yet (draw the arrow fallback meanwhile).
 */
export function getAircraftSprite(
  iconSrc: string,
  look: AircraftModelLook,
  tone: AircraftModelTone,
  selected: boolean,
  sizePx: number,
  dpr: number,
  lightBucket: number,
): AircraftSprite | null {
  if (!iconSrc) return null;
  const img = ensureImage(iconSrc);
  if (!img) return null;
  const key = `${iconSrc}|${look.dark ? 1 : 0}|${tone}|${selected ? 1 : 0}|${sizePx.toFixed(1)}|${dpr}|${lightBucket}`;
  const cached = recall(key);
  if (cached) return cached;
  return remember(
    key,
    buildSilhouetteSprite(
      img,
      look,
      tone,
      selected,
      sizePx,
      dpr,
      spriteHeadingForBucket(lightBucket),
    ),
  );
}

/** Small white sphere for slow traffic; a sphere's lighting ignores heading. */
export function getAircraftDotSprite(
  look: AircraftModelLook,
  tone: AircraftModelTone,
  selected: boolean,
  dpr: number,
): AircraftSprite {
  const key = `dot|${look.dark ? 1 : 0}|${tone}|${selected ? 1 : 0}|${dpr}`;
  const cached = recall(key);
  if (cached) return cached;

  const style = resolveAircraftShadow(look, selected);
  const r = DOT_RADIUS_PX;
  const blur = SHADOW_BLUR_PX + style.spreadPx;
  const pad = Math.ceil(blur * 1.5 + 1.2 * style.lift + 1);
  const sizeCss = r * 2 + pad * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sizeCss * dpr));
  canvas.height = canvas.width;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const c = sizeCss / 2;
    ctx.scale(dpr, dpr);
    const disc = (radius: number, fill: string | CanvasGradient) => {
      ctx.beginPath();
      ctx.arc(c, c, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    };
    ctx.save();
    ctx.shadowColor = rgbCss([0, 0, 0], Math.min(1, (style.alpha + style.spreadAlpha) * 1.4));
    ctx.shadowBlur = blur * dpr;
    ctx.shadowOffsetX = 0.6 * style.lift * dpr;
    ctx.shadowOffsetY = 0.9 * style.lift * dpr;
    disc(r, "#000");
    ctx.restore();
    const l = look.lightDir;
    const lit = shadeRgb(look, tone, shadeForNormal(look, l));
    const dim = shadeRgb(look, tone, shadeForNormal(look, [-l[0], -l[1], 0.2]));
    const grad = ctx.createRadialGradient(
      c + l[0] * r * 0.55,
      c - l[1] * r * 0.55,
      r * 0.15,
      c,
      c,
      r,
    );
    grad.addColorStop(0, rgbCss(lit));
    grad.addColorStop(1, rgbCss(dim));
    disc(r, grad);
  }
  return remember(key, { canvas, sizeCss });
}

export function aircraftSpriteCacheSize() {
  return sprites.size;
}
