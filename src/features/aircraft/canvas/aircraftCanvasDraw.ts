// Per-aircraft canvas drawing. Each helper draws ONE plane into a 2D context
// that the layer has already scaled by DPR and translated into layer-pixel
// space, so these draw in CSS pixels. Visual spec (user-approved): silhouette /
// arrow / dot + heading + colour + a single static drop-shadow + label; a
// minimal selected ring. NO 3D tilt, plate disc, nose beam, or nav lights.

import type { AircraftDrawDescriptor } from "./aircraftCanvasModel";
import { getAircraftSprite } from "./aircraftSpriteCache";
import { resolveAircraftSpriteRasterPx } from "./aircraftZoomSizeModel";
import type { MapLabelBox } from "../../airport/map/mapLabelVisibility";

const DOT_RADIUS_PX = 3.5;
const FALLBACK_SHADOW_BLUR_PX = 2.2;

export interface AircraftCanvasPalette {
  departure: string;
  arrival: string;
  ground: string;
  unknown: string;
  /** PRIMARY target (page subject / tracked) — the signal-gray accent. */
  focal: string;
  /** SECONDARY target (clicked) — the alternate neutral signal. */
  selected: string;
  /** Contrast halo (light-on-dark / dark-on-light) — the static drop-shadow. */
  halo: string;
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

function drawArrowPath(ctx: CanvasRenderingContext2D, sizePx: number) {
  // Vector arrow: viewBox 0 0 24 24, path M12 2 L16 20 L12 17 L8 20 Z, centred
  // on (12,12) and drawn so the 24-unit box spans the glyph size.
  const k = sizePx / 24;
  ctx.scale(k, k);
  ctx.translate(-12, -12);
  ctx.beginPath();
  ctx.moveTo(12, 2);
  ctx.lineTo(16, 20);
  ctx.lineTo(12, 17);
  ctx.lineTo(8, 20);
  ctx.closePath();
}

/** Draw the rotated glyph (silhouette sprite, or arrow / dot fallback). */
export function drawAircraftGlyph(
  ctx: CanvasRenderingContext2D,
  d: AircraftDrawDescriptor,
  x: number,
  y: number,
  displayedHeadingDeg: number,
  palette: AircraftCanvasPalette,
  dpr: number,
  sizePx: number,
) {
  const color = colorFor(d, palette);
  ctx.save();
  ctx.globalAlpha = d.opacity;

  if (d.kind === "dot") {
    ctx.beginPath();
    ctx.arc(x, y, DOT_RADIUS_PX, 0, Math.PI * 2);
    ctx.shadowColor = palette.halo;
    ctx.shadowBlur = FALLBACK_SHADOW_BLUR_PX;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.translate(x, y);
  ctx.rotate((displayedHeadingDeg * Math.PI) / 180);
  const rasterPx = resolveAircraftSpriteRasterPx(sizePx);

  const sprite =
    d.kind === "silhouette"
      ? getAircraftSprite(d.iconSrc, color, palette.halo, rasterPx, dpr)
      : null;

  if (sprite) {
    // Sprite already carries the baked drop-shadow — plain drawImage, no shadow.
    const s = sprite.sizeCss * (sizePx / rasterPx);
    ctx.drawImage(sprite.canvas, -s / 2, -s / 2, s, s);
  } else {
    // Arrow fallback (no silhouette, or sprite still loading).
    ctx.shadowColor = palette.halo;
    ctx.shadowBlur = FALLBACK_SHADOW_BLUR_PX;
    ctx.fillStyle = color;
    drawArrowPath(ctx, sizePx);
    ctx.fill();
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
