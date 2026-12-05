// Landing / taxi light thrown ahead of the nose. One cached sprite per theme
// holds a feathered cone: radial falloff from the lamp, Gaussian sides and a
// small bloom at the lamp, so it reads as light on the ground rather than a
// shape. Callers map it onto the projected beam with one affine transform.

export type HeadlightMode = "landing" | "taxi";

export type HeadlightPoint = readonly [number, number];

export interface HeadlightSprite {
  canvas: HTMLCanvasElement;
  /** Lamp position inside the sprite, in sprite pixels. */
  apexX: number;
  width: number;
  height: number;
}

/** Beam reach and half-extent in aircraft lengths (the mesh's local units). */
export const HEADLIGHT_GEOMETRY: Record<HeadlightMode, { reach: number; halfExtent: number }> = {
  landing: { reach: 1.35, halfExtent: 0.75 },
  taxi: { reach: 0.8, halfExtent: 0.5 },
};

const PEAK_ALPHA: Record<"day" | "night", Record<HeadlightMode, number>> = {
  day: { landing: 0.3, taxi: 0.22 },
  night: { landing: 0.34, taxi: 0.24 },
};

const SPRITE_WIDTH = 176;
const SPRITE_HEIGHT = 112;
const SPRITE_APEX_X = 24;
const NEAR_HALF_WIDTH = 0.1;
const FAR_HALF_WIDTH = 0.62;
const SIDE_SHARPNESS = 1.5;
const APEX_FADE = 0.035;
const BLOOM_RADIUS = 0.07;
const BLOOM_GAIN = 0.55;

export function resolveHeadlightMode({
  onGround,
  altitudeFt,
  speedKt,
}: {
  onGround: boolean;
  altitudeFt: number;
  speedKt: number;
}): HeadlightMode | null {
  if (onGround) return speedKt > 1.5 ? "taxi" : null;
  return altitudeFt < 10500 ? "landing" : null;
}

export function resolveHeadlightAlpha(mode: HeadlightMode, dark: boolean, opacity: number) {
  return PEAK_ALPHA[dark ? "night" : "day"][mode] * opacity;
}

/**
 * Light intensity (0..1) at a point of the sprite. `u` runs from the lamp (0)
 * to the end of the beam (1); `v` is the lateral offset, ±1 at the sprite edge.
 */
export function headlightIntensity(u: number, v: number) {
  if (u >= 1) return 0;
  const along = u < 0 ? Math.exp(-((u / APEX_FADE) ** 2)) : (1 - u) ** 1.5;
  const halfWidth = NEAR_HALF_WIDTH + Math.max(0, u) * (FAR_HALF_WIDTH - NEAR_HALF_WIDTH);
  const side = Math.exp(-SIDE_SHARPNESS * (v / halfWidth) ** 2);
  const bloom = BLOOM_GAIN * Math.exp(-((u * u + v * v * 0.5) / BLOOM_RADIUS ** 2));
  return Math.min(1, along * side + bloom);
}

const sprites = new Map<string, HeadlightSprite>();

export function getHeadlightSprite(dark: boolean): HeadlightSprite | null {
  const key = dark ? "night" : "day";
  const cached = sprites.get(key);
  if (cached) return cached;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = SPRITE_WIDTH;
  canvas.height = SPRITE_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const [r, g, b] = dark ? [255, 244, 218] : [246, 196, 92];
  const image = ctx.createImageData(SPRITE_WIDTH, SPRITE_HEIGHT);
  const halfHeight = SPRITE_HEIGHT / 2;
  const reach = SPRITE_WIDTH - SPRITE_APEX_X;
  for (let y = 0; y < SPRITE_HEIGHT; y += 1) {
    const v = (y + 0.5 - halfHeight) / halfHeight;
    for (let x = 0; x < SPRITE_WIDTH; x += 1) {
      const u = (x + 0.5 - SPRITE_APEX_X) / reach;
      const i = (y * SPRITE_WIDTH + x) * 4;
      image.data[i] = r;
      image.data[i + 1] = g;
      image.data[i + 2] = b;
      image.data[i + 3] = Math.round(headlightIntensity(u, v) * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
  const sprite = { canvas, apexX: SPRITE_APEX_X, width: SPRITE_WIDTH, height: SPRITE_HEIGHT };
  sprites.set(key, sprite);
  return sprite;
}

/**
 * Draw the sprite so its lamp sits on `apex`, its axis runs to `tip` and its
 * lateral edge reaches `apex + side`. The three points come from the caller's
 * projection, so a banked or pitched airframe skews the pool correctly.
 */
export function drawHeadlight(
  ctx: CanvasRenderingContext2D,
  sprite: HeadlightSprite,
  apex: HeadlightPoint,
  tip: HeadlightPoint,
  side: HeadlightPoint,
  alpha: number,
) {
  if (alpha <= 0.002) return;
  const reach = sprite.width - sprite.apexX;
  const halfHeight = sprite.height / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.transform(
    (tip[0] - apex[0]) / reach,
    (tip[1] - apex[1]) / reach,
    side[0] / halfHeight,
    side[1] / halfHeight,
    apex[0],
    apex[1],
  );
  ctx.drawImage(sprite.canvas, -sprite.apexX, -halfHeight);
  ctx.restore();
}

const FLAT_NOSE_OFFSET = 0.46;

/** 2D fallback: the same pool, laid flat along the heading. */
export function drawFlatHeadlight(
  ctx: CanvasRenderingContext2D,
  mode: HeadlightMode,
  dark: boolean,
  x: number,
  y: number,
  headingDeg: number,
  sizePx: number,
  opacity: number,
) {
  const sprite = getHeadlightSprite(dark);
  if (!sprite) return;
  const rad = (headingDeg * Math.PI) / 180;
  const forward: HeadlightPoint = [Math.sin(rad), -Math.cos(rad)];
  const lateral: HeadlightPoint = [Math.cos(rad), Math.sin(rad)];
  const { reach, halfExtent } = HEADLIGHT_GEOMETRY[mode];
  const apex: HeadlightPoint = [
    x + forward[0] * FLAT_NOSE_OFFSET * sizePx,
    y + forward[1] * FLAT_NOSE_OFFSET * sizePx,
  ];
  const tip: HeadlightPoint = [
    apex[0] + forward[0] * reach * sizePx,
    apex[1] + forward[1] * reach * sizePx,
  ];
  const prevComposite = ctx.globalCompositeOperation;
  if (dark) ctx.globalCompositeOperation = "lighter";
  drawHeadlight(
    ctx,
    sprite,
    apex,
    tip,
    [lateral[0] * halfExtent * sizePx, lateral[1] * halfExtent * sizePx],
    resolveHeadlightAlpha(mode, dark, opacity),
  );
  ctx.globalCompositeOperation = prevComposite;
}
