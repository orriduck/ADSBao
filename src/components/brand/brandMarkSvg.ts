export const BRAND_MARK_VIEWBOX = "0 0 512 512";

export const BRAND_MARK_RADIUS = {
  outer: 112,
  innerRim: 109,
} as const;

export const BRAND_MARK_PATHS = {
  leftWing:
    "M 256 100 L 252 100 L 109 348 Q 106 354 112 357 L 158 381 Q 163 383 166 378 L 256 206 Z",
  rightWing:
    "M 256 100 L 260 100 L 403 348 Q 406 354 400 357 L 354 381 Q 349 383 346 378 L 256 206 Z",
  horizonCarve: "M 102 296 Q 256 238 410 296",
  horizonBlade: "M 118 292 Q 256 229 394 292 Q 256 255 118 292 Z",
  runwayCenterline:
    "M 248 306 L 264 306 L 273 374 Q 274 379 269 379 L 243 379 Q 238 379 239 374 Z",
} as const;

export const BRAND_MARK_PALETTE = {
  bgTop: "#1c1f26",
  bgMid: "#111318",
  bgBottom: "#08090c",
  sheenOpacity: 0.09,
  rimTopOpacity: 0.18,
  rimMidOpacity: 0.04,
  rimBottomOpacity: 0.09,
  leftWingTop: "#ffffff",
  leftWingBottom: "#e2e6ee",
  rightWingTop: "#d5dbe5",
  rightWingBottom: "#adb6c4",
  bladeEdgeColor: "#f3f4f7",
  bladeEdgeOpacity: 0.48,
  bladeMidColor: "#ffffff",
} as const;

export interface RenderBrandMarkSvgOptions {
  rounded: boolean;
  idPrefix?: string;
}

export function renderBrandMarkSvg({
  rounded,
  idPrefix = "adsbao",
}: RenderBrandMarkSvgOptions): string {
  const rx = rounded ? BRAND_MARK_RADIUS.outer : 0;
  const innerRim = rounded
    ? `  <rect x="3" y="3" width="506" height="506" rx="${BRAND_MARK_RADIUS.innerRim}" fill="none" stroke="url(#${idPrefix}-rim)" stroke-width="6" />\n`
    : "";

  return [
    `<svg viewBox="${BRAND_MARK_VIEWBOX}" width="512" height="512" xmlns="http://www.w3.org/2000/svg">`,
    "  <defs>",
    `    <linearGradient id="${idPrefix}-bg" x1="0" y1="0" x2="0" y2="1">`,
    `      <stop offset="0%" stop-color="${BRAND_MARK_PALETTE.bgTop}" />`,
    `      <stop offset="52%" stop-color="${BRAND_MARK_PALETTE.bgMid}" />`,
    `      <stop offset="100%" stop-color="${BRAND_MARK_PALETTE.bgBottom}" />`,
    "    </linearGradient>",
    `    <radialGradient id="${idPrefix}-sheen" cx="50%" cy="14%" r="68%">`,
    `      <stop offset="0%" stop-color="#ffffff" stop-opacity="${BRAND_MARK_PALETTE.sheenOpacity}" />`,
    `      <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />`,
    "    </radialGradient>",
    `    <linearGradient id="${idPrefix}-rim" x1="0" y1="0" x2="0" y2="1">`,
    `      <stop offset="0%" stop-color="#ffffff" stop-opacity="${BRAND_MARK_PALETTE.rimTopOpacity}" />`,
    `      <stop offset="50%" stop-color="#ffffff" stop-opacity="${BRAND_MARK_PALETTE.rimMidOpacity}" />`,
    `      <stop offset="100%" stop-color="#ffffff" stop-opacity="${BRAND_MARK_PALETTE.rimBottomOpacity}" />`,
    "    </linearGradient>",
    `    <linearGradient id="${idPrefix}-left" x1="0" y1="0" x2="0.4" y2="1">`,
    `      <stop offset="0%" stop-color="${BRAND_MARK_PALETTE.leftWingTop}" />`,
    `      <stop offset="100%" stop-color="${BRAND_MARK_PALETTE.leftWingBottom}" />`,
    "    </linearGradient>",
    `    <linearGradient id="${idPrefix}-right" x1="0" y1="0" x2="0.6" y2="1">`,
    `      <stop offset="0%" stop-color="${BRAND_MARK_PALETTE.rightWingTop}" />`,
    `      <stop offset="100%" stop-color="${BRAND_MARK_PALETTE.rightWingBottom}" />`,
    "    </linearGradient>",
    `    <linearGradient id="${idPrefix}-blade" x1="0" y1="0.5" x2="1" y2="0.5">`,
    `      <stop offset="0%" stop-color="${BRAND_MARK_PALETTE.bladeEdgeColor}" stop-opacity="${BRAND_MARK_PALETTE.bladeEdgeOpacity}" />`,
    `      <stop offset="50%" stop-color="${BRAND_MARK_PALETTE.bladeMidColor}" stop-opacity="1" />`,
    `      <stop offset="100%" stop-color="${BRAND_MARK_PALETTE.bladeEdgeColor}" stop-opacity="${BRAND_MARK_PALETTE.bladeEdgeOpacity}" />`,
    "    </linearGradient>",
    `    <mask id="${idPrefix}-horizon-mask">`,
    `      <rect width="512" height="512" fill="#ffffff" />`,
    `      <path d="${BRAND_MARK_PATHS.horizonCarve}" fill="none" stroke="#000000" stroke-width="28" stroke-linecap="round" />`,
    "    </mask>",
    "  </defs>",
    `  <rect width="512" height="512" rx="${rx}" fill="url(#${idPrefix}-bg)" />`,
    `  <rect width="512" height="512" rx="${rx}" fill="url(#${idPrefix}-sheen)" />`,
    innerRim.trimEnd(),
    `  <g mask="url(#${idPrefix}-horizon-mask)">`,
    `    <path d="${BRAND_MARK_PATHS.leftWing}" fill="url(#${idPrefix}-left)" />`,
    `    <path d="${BRAND_MARK_PATHS.rightWing}" fill="url(#${idPrefix}-right)" />`,
    "  </g>",
    `  <path d="${BRAND_MARK_PATHS.horizonBlade}" fill="url(#${idPrefix}-blade)" />`,
    `  <path d="${BRAND_MARK_PATHS.runwayCenterline}" fill="url(#${idPrefix}-left)" />`,
    "</svg>",
  ]
    .filter((line) => line.length > 0)
    .join("\n");
}
