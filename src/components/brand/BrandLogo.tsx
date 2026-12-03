import { useId } from "react";

// Minimalist ADSBao instrument mark: obsidian squircle, precision 240° radar
// sweep arc, ascending swept-wing aircraft chevron, and live ADS-B signal dot.
// Shared 1:1 with the content-hashed PNG app/PWA/favicon assets.
export default function BrandLogo({
  size = 30,
  className = "",
  animated = false,
  ariaLabel = "ADSBao",
}) {
  const uid = useId().replace(/:/g, "");
  const bgId = `adsbao-bg-${uid}`;
  const rimId = `adsbao-rim-${uid}`;
  const arcId = `adsbao-arc-${uid}`;

  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      role="img"
      aria-label={ariaLabel}
      className={`${className} ${animated ? "brand-logo--animated" : ""}`.trim()}
    >
      <defs>
        <linearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#17191e" />
          <stop offset="100%" stopColor="#0a0b0e" />
        </linearGradient>
        <linearGradient id={rimId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="50%" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.08" />
        </linearGradient>
        <linearGradient id={arcId} x1="0.15" y1="0.85" x2="0.85" y2="0.15">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.42" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${bgId})`} />
      <rect
        x="3"
        y="3"
        width="506"
        height="506"
        rx="109"
        fill="none"
        stroke={`url(#${rimId})`}
        strokeWidth="6"
      />
      <path
        d="M 157.0 355.0 A 140 140 0 1 1 355.0 355.0"
        fill="none"
        stroke={`url(#${arcId})`}
        strokeWidth="20"
        strokeLinecap="round"
      />
      <path
        d="M 326 186 L 178 238 L 244 268 L 274 334 Z"
        fill="#f5f5f7"
      />
      <circle cx="157" cy="355" r="18" fill="#34d399" />
    </svg>
  );
}
