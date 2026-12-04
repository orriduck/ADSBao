// Per-aircraft canvas drawing. Each helper draws ONE plane into a 2D context
// that the layer has already scaled by DPR and translated into layer-pixel
// space, so these draw in CSS pixels. Glyphs follow the white painted-model
// look (aircraftModelLook.ts): cached sprites for silhouettes and dots, a
// two-facet arrow lit per frame with flat fills (no gradients, no canvas
// shadows), and a label in the theme's ink.

import type { AircraftDrawDescriptor } from "./aircraftCanvasModel";
import {
  getAircraftDotSprite,
  getAircraftSprite,
  getRotorDiscSprite,
} from "./aircraftSpriteCache";
import { getHelicopterRotorMounts } from "../webgl/aircraft3DMeshStore";
import { resolveAircraftSpriteRasterPx } from "./aircraftZoomSizeModel";
import {
  facetNormalForHeading,
  resolveAircraftCastShadowPx,
  resolveAircraftShadow,
  resolveSpriteLightBucket,
  rgbCss,
  shadeForNormal,
  shadeRgb,
  type AircraftModelLook,
  type AircraftModelTone,
} from "./aircraftModelLook";
import type { MapLabelBox } from "../../airport/map/mapLabelVisibility";
import { toRadians } from "../../../utils/math";

const ARROW_FACET_SLOPE_RAD = 0.62;

export interface AircraftCanvasPalette {
  departure: string;
  arrival: string;
  ground: string;
  unknown: string;
  /** PRIMARY target (page subject / tracked) — the signal-gray accent. */
  focal: string;
  /** SECONDARY target (clicked) — the alternate neutral signal. */
  selected: string;
  /** Glow behind label text for legibility on the basemap. */
  labelGlow: string;
  monoFont: string;
  /** Label font weight — tracks the global `--weight-regular` token. */
  labelWeight: string;
}

// Target emphasis wins over the movement colour. Focal outranks selected so the
// page subject keeps the primary signal even while it is also the clicked marker.
export function colorFor(
  d: AircraftDrawDescriptor,
  palette: AircraftCanvasPalette,
) {
  if (d.focal) return palette.focal;
  if (d.selected) return palette.selected;
  return palette[d.colorKey];
}

export function modelToneFor(d: AircraftDrawDescriptor): AircraftModelTone {
  return d.colorKey === "ground" ? "ground" : "air";
}

function arrowPath(ctx: CanvasRenderingContext2D) {
  // Vector arrow: viewBox 0 0 24 24, path M12 2 L16 20 L12 17 L8 20 Z.
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(16, 20);
  ctx.lineTo(12, 17);
  ctx.lineTo(8, 20);
  ctx.closePath();
}

// Per-frame arrows reuse cached CSS strings: facets by quantised shade, and
// shadows by alpha.
const FACET_STEPS = 48;
const FACET_SLOTS = 64;
const facetFills: string[] = [];
const shadowFills = new Map<number, string>();

function facetFill(look: AircraftModelLook, tone: AircraftModelTone, shade: number) {
  const q = Math.round(shade * FACET_STEPS);
  const slot = ((look.dark ? 2 : 0) + (tone === "ground" ? 1 : 0)) * FACET_SLOTS + q;
  return (facetFills[slot] ??= rgbCss(shadeRgb(look, tone, q / FACET_STEPS)));
}

function shadowFill(alpha: number) {
  let fill = shadowFills.get(alpha);
  if (!fill) {
    fill = rgbCss([0, 0, 0], alpha);
    shadowFills.set(alpha, fill);
  }
  return fill;
}

/** Arrow as a ridged chevron: the two facets take their light per heading. */
function drawArrowModel(
  ctx: CanvasRenderingContext2D,
  d: AircraftDrawDescriptor,
  x: number,
  y: number,
  headingDeg: number,
  look: AircraftModelLook,
  sizePx: number,
) {
  const tone = modelToneFor(d);
  const k = sizePx / 24;
  const rad = toRadians(headingDeg);
  const style = resolveAircraftShadow(look, d.selected || d.focal);
  const cast = resolveAircraftCastShadowPx(0, tone === "ground");

  ctx.save();
  ctx.translate(x + cast.x * style.lift, y + cast.y * style.lift);
  ctx.rotate(rad);
  ctx.scale(k, k);
  ctx.translate(-12, -12);
  ctx.lineJoin = "round";
  if (style.spreadPx > 0) {
    arrowPath(ctx);
    ctx.lineWidth = (style.spreadPx * 2) / k;
    ctx.strokeStyle = shadowFill(style.spreadAlpha);
    ctx.stroke();
  }
  arrowPath(ctx);
  ctx.fillStyle = shadowFill(style.alpha);
  ctx.fill();
  ctx.restore();

  ctx.translate(x, y);
  ctx.rotate(rad);
  ctx.scale(k, k);
  ctx.translate(-12, -12);
  const port = shadeForNormal(look, facetNormalForHeading(headingDeg, -ARROW_FACET_SLOPE_RAD));
  const starboard = shadeForNormal(look, facetNormalForHeading(headingDeg, ARROW_FACET_SLOPE_RAD));
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(12, 17);
  ctx.lineTo(8, 20);
  ctx.closePath();
  ctx.fillStyle = facetFill(look, tone, port);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(16, 20);
  ctx.lineTo(12, 17);
  ctx.closePath();
  ctx.fillStyle = facetFill(look, tone, starboard);
  ctx.fill();
}

/**
 * Draw the rotated glyph (silhouette sprite, or arrow / dot fallback). A
 * helicopter given `rotorSpinRad` shows a turning disc instead of its baked
 * rotor; `null` keeps the baked (parked) rotor.
 */
export function drawAircraftGlyph(
  ctx: CanvasRenderingContext2D,
  d: AircraftDrawDescriptor,
  x: number,
  y: number,
  displayedHeadingDeg: number,
  look: AircraftModelLook,
  dpr: number,
  sizePx: number,
  rotorSpinRad: number | null = null,
) {
  const tone = modelToneFor(d);
  const emphasised = d.selected || d.focal;
  ctx.save();
  ctx.globalAlpha = d.opacity;

  if (d.kind === "dot") {
    const dot = getAircraftDotSprite(look, tone, emphasised, dpr);
    ctx.drawImage(dot.canvas, x - dot.sizeCss / 2, y - dot.sizeCss / 2, dot.sizeCss, dot.sizeCss);
    ctx.restore();
    return;
  }

  const rasterPx = resolveAircraftSpriteRasterPx(sizePx);
  const sprite =
    d.kind === "silhouette"
      ? getAircraftSprite(
          d.iconSrc,
          look,
          tone,
          emphasised,
          rasterPx,
          dpr,
          resolveSpriteLightBucket(displayedHeadingDeg),
          rotorSpinRad == null ? null : getHelicopterRotorMounts(d.iconName),
        )
      : null;

  if (sprite) {
    // Sprite already carries its light and shadow — plain drawImage.
    ctx.translate(x, y);
    ctx.rotate(toRadians(displayedHeadingDeg));
    const s = sprite.sizeCss * (sizePx / rasterPx);
    ctx.drawImage(sprite.canvas, -s / 2, -s / 2, s, s);
    for (const mount of sprite.rotors ?? []) {
      const r = mount.radius * sizePx;
      ctx.save();
      ctx.translate(mount.x * sizePx, -mount.y * sizePx);
      ctx.rotate(-(rotorSpinRad ?? 0) * mount.direction);
      ctx.drawImage(getRotorDiscSprite(look, mount.direction), -r, -r, r * 2, r * 2);
      ctx.restore();
    }
  } else {
    drawArrowModel(ctx, d, x, y, displayedHeadingDeg, look, sizePx);
  }
  ctx.restore();
}

const LABEL_FONT_PX = 10;
const LABEL_BADGE_FONT_PX = 8;
const LABEL_GAP_PX = 3;
const labelWidthCache = new Map<string, number>();

const labelFont = (palette: AircraftCanvasPalette, px: number) =>
  `${palette.labelWeight} ${px}px ${palette.monoFont}`;

function measureLabelText(ctx: CanvasRenderingContext2D, font: string, text: string) {
  const key = `${font}|${text}`;
  const cached = labelWidthCache.get(key);
  if (cached != null) return cached;
  if (labelWidthCache.size > 4000) labelWidthCache.clear();
  ctx.save();
  ctx.font = font;
  const width = ctx.measureText(text).width;
  ctx.restore();
  labelWidthCache.set(key, width);
  return width;
}

/** Screen box of the callsign label, for the shared map-label collision rule. */
export function aircraftLabelBox(
  ctx: CanvasRenderingContext2D,
  d: AircraftDrawDescriptor,
  x: number,
  y: number,
  palette: AircraftCanvasPalette,
  sizePx: number,
): MapLabelBox {
  const left = x + sizePx / 2 + LABEL_GAP_PX;
  let width = measureLabelText(ctx, labelFont(palette, LABEL_FONT_PX), d.label);
  if (d.sourceBadge) {
    width +=
      LABEL_GAP_PX +
      measureLabelText(ctx, labelFont(palette, LABEL_BADGE_FONT_PX), d.sourceBadge);
  }
  const halfHeight = LABEL_FONT_PX / 2 + 1;
  return { left, top: y + 1 - halfHeight, right: left + width, bottom: y + 1 + halfHeight };
}

/** Draw the callsign label (+ optional source badge) to the right of the glyph. */
export function drawAircraftLabel(
  ctx: CanvasRenderingContext2D,
  d: AircraftDrawDescriptor,
  x: number,
  y: number,
  palette: AircraftCanvasPalette,
  sizePx: number,
) {
  if (!d.label) return;
  const color = colorFor(d, palette);
  const lx = x + sizePx / 2 + LABEL_GAP_PX;
  ctx.save();
  ctx.globalAlpha = d.opacity;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.shadowColor = palette.labelGlow;
  ctx.shadowBlur = 4;

  const font = labelFont(palette, LABEL_FONT_PX);
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(d.label, lx, y + 1);

  if (d.sourceBadge) {
    const w = measureLabelText(ctx, font, d.label);
    ctx.globalAlpha = d.opacity * 0.7;
    ctx.font = labelFont(palette, LABEL_BADGE_FONT_PX);
    ctx.fillText(d.sourceBadge, lx + w + LABEL_GAP_PX, y + 1);
  }
  ctx.restore();
}
