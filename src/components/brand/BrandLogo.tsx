import { useId } from "react";

import {
  BRAND_MARK_PALETTE,
  BRAND_MARK_PATHS,
  BRAND_MARK_RADIUS,
  BRAND_MARK_VIEWBOX,
} from "./brandMarkSvg";

// Machined aerospace B1.1 mark: obsidian tile, dual-facet swept-delta A wings,
// tapered airfoil horizon blade, and perspective runway centerline.
// Shares exact geometry 1:1 with scripts/build-brand-assets.ts PNG exports.
export default function BrandLogo({
  size = 30,
  className = "",
  animated = false,
  ariaLabel = "ADSBao",
}) {
  const uid = useId().replace(/:/g, "");
  const bgId = `adsbao-bg-${uid}`;
  const sheenId = `adsbao-sheen-${uid}`;
  const rimId = `adsbao-rim-${uid}`;
  const leftId = `adsbao-left-${uid}`;
  const rightId = `adsbao-right-${uid}`;
  const bladeId = `adsbao-blade-${uid}`;
  const maskId = `adsbao-mask-${uid}`;

  return (
    <svg
      viewBox={BRAND_MARK_VIEWBOX}
      width={size}
      height={size}
      role="img"
      aria-label={ariaLabel}
      className={`${className} ${animated ? "brand-logo--animated" : ""}`.trim()}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={BRAND_MARK_PALETTE.bgTop} />
          <stop offset="52%" stopColor={BRAND_MARK_PALETTE.bgMid} />
          <stop offset="100%" stopColor={BRAND_MARK_PALETTE.bgBottom} />
        </linearGradient>
        <radialGradient id={sheenId} cx="50%" cy="14%" r="68%">
          <stop
            offset="0%"
            stopColor="#ffffff"
            stopOpacity={BRAND_MARK_PALETTE.sheenOpacity}
          />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rimId} x1="0" y1="0" x2="0" y2="1">
          <stop
            offset="0%"
            stopColor="#ffffff"
            stopOpacity={BRAND_MARK_PALETTE.rimTopOpacity}
          />
          <stop
            offset="50%"
            stopColor="#ffffff"
            stopOpacity={BRAND_MARK_PALETTE.rimMidOpacity}
          />
          <stop
            offset="100%"
            stopColor="#ffffff"
            stopOpacity={BRAND_MARK_PALETTE.rimBottomOpacity}
          />
        </linearGradient>
        <linearGradient id={leftId} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor={BRAND_MARK_PALETTE.leftWingTop} />
          <stop offset="100%" stopColor={BRAND_MARK_PALETTE.leftWingBottom} />
        </linearGradient>
        <linearGradient id={rightId} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor={BRAND_MARK_PALETTE.rightWingTop} />
          <stop offset="100%" stopColor={BRAND_MARK_PALETTE.rightWingBottom} />
        </linearGradient>
        <linearGradient id={bladeId} x1="0" y1="0.5" x2="1" y2="0.5">
          <stop
            offset="0%"
            stopColor={BRAND_MARK_PALETTE.bladeEdgeColor}
            stopOpacity={BRAND_MARK_PALETTE.bladeEdgeOpacity}
          />
          <stop offset="50%" stopColor={BRAND_MARK_PALETTE.bladeMidColor} stopOpacity="1" />
          <stop
            offset="100%"
            stopColor={BRAND_MARK_PALETTE.bladeEdgeColor}
            stopOpacity={BRAND_MARK_PALETTE.bladeEdgeOpacity}
          />
        </linearGradient>
        <mask id={maskId}>
          <rect width="512" height="512" fill="#ffffff" />
          <path
            d={BRAND_MARK_PATHS.horizonCarve}
            fill="none"
            stroke="#000000"
            strokeWidth="28"
            strokeLinecap="round"
          />
        </mask>
      </defs>
      <rect width="512" height="512" rx={BRAND_MARK_RADIUS.outer} fill={`url(#${bgId})`} />
      <rect width="512" height="512" rx={BRAND_MARK_RADIUS.outer} fill={`url(#${sheenId})`} />
      <rect
        x="3"
        y="3"
        width="506"
        height="506"
        rx={BRAND_MARK_RADIUS.innerRim}
        fill="none"
        stroke={`url(#${rimId})`}
        strokeWidth="6"
      />
      <g mask={`url(#${maskId})`}>
        <path d={BRAND_MARK_PATHS.leftWing} fill={`url(#${leftId})`} />
        <path d={BRAND_MARK_PATHS.rightWing} fill={`url(#${rightId})`} />
      </g>
      <path d={BRAND_MARK_PATHS.horizonBlade} fill={`url(#${bladeId})`} />
      <path d={BRAND_MARK_PATHS.runwayCenterline} fill={`url(#${leftId})`} />
    </svg>
  );
}
