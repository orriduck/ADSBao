import type { ReactNode } from "react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { cn } from "@/lib/utils";

type MetaRow = { label: ReactNode; value: ReactNode };

export function MobilePreviewIdentityBand({
  icon,
  children,
  className,
}: {
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mobile-preview-identity-band", className)}>
      <span
        className="mobile-preview-identity-rail"
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="mobile-preview-identity-content">{children}</div>
    </div>
  );
}

export function PreviewWayfindingRail({
  icon,
}: {
  icon: ReactNode;
}) {
  return (
    <span
      className="aircraft-preview-wayfinding-rail"
      aria-hidden="true"
    >
      {icon}
    </span>
  );
}

// Shared chrome for the non-aircraft preview cards so they match the aircraft
// card: a primary identity (mono for codes, sans for names) with an optional
// secondary on the right, quiet sublines, and the shared metadata rows.

export function PreviewCardHeader({
  primary,
  primaryMono = true,
  secondary,
  sublines = [],
}: {
  primary: ReactNode;
  primaryMono?: boolean;
  secondary?: ReactNode;
  sublines?: ReactNode[];
}) {
  const inlineSecondary = primaryMono && Boolean(secondary);
  const resolvedSublines = [
    ...(!primaryMono && secondary ? [secondary] : []),
    ...sublines,
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-w-0 items-baseline justify-between gap-2.5">
        <span
          className={cn(
            "notranslate min-w-0 truncate text-atc-text",
            primaryMono
              ? "font-mono text-[19px] leading-tight tracking-[0.01em]"
              : "text-[16px] leading-snug tracking-[-0.01em]",
          )}
          translate="no"
          title={typeof primary === "string" ? primary : undefined}
        >
          {primary}
        </span>
        {inlineSecondary ? (
          <span
            className="notranslate flex-none whitespace-nowrap text-[12px] text-atc-dim"
            translate="no"
          >
            {secondary}
          </span>
        ) : null}
      </div>
      {resolvedSublines.map((line, index) => (
        <div
          key={index}
          className={cn(
            "min-w-0 truncate leading-snug",
            index === 0
              ? "text-[12.5px] text-atc-dim"
              : "text-[11.5px] text-[color-mix(in_oklab,var(--atc-text)_46%,transparent)]",
          )}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

export function PreviewMetaRows({ rows }: { rows: MetaRow[] }) {
  if (!rows.length) return null;
  return (
    <dl className="aircraft-preview-metadata">
      {rows.map((row, index) => (
        <div className="aircraft-preview-meta-row" key={index}>
          <dt className="aircraft-preview-meta-row__label">{row.label}</dt>
          <dd
            className="aircraft-preview-meta-row__value notranslate min-w-0 truncate"
            translate="no"
          >
            {typeof row.value === "string" || typeof row.value === "number"
              ? <AnimatedNumber value={row.value} />
              : row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

// Compact mobile header: primary (+ optional secondary on the right) over a
// quiet subline — same look as the aircraft mobile card.
export function MobilePreviewHeader({
  primary,
  primaryMono = true,
  secondary,
  subline,
}: {
  primary: ReactNode;
  primaryMono?: boolean;
  secondary?: ReactNode;
  subline?: ReactNode;
}) {
  const inlineSecondary = primaryMono && Boolean(secondary);
  const resolvedSubline = subline || (!primaryMono ? secondary : null);

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-baseline gap-2">
        <span
          className={cn(
            "notranslate min-w-0 truncate text-atc-text",
            primaryMono
              ? "font-mono text-[18px] leading-tight"
              : "text-[15.5px] leading-snug tracking-[-0.01em]",
          )}
          translate="no"
          title={typeof primary === "string" ? primary : undefined}
        >
          {primary}
        </span>
        {inlineSecondary ? (
          <span
            className="notranslate flex-none whitespace-nowrap text-[12px] text-atc-dim"
            translate="no"
          >
            {secondary}
          </span>
        ) : null}
      </div>
      {resolvedSubline ? (
        <div className="mt-1 min-w-0 truncate text-[12px] leading-snug text-atc-dim">
          {resolvedSubline}
        </div>
      ) : null}
    </div>
  );
}

// Dot-separated mobile detail line (e.g. "12.8 NM · 49 ft"), matching the
// aircraft telemetry line.
export function MobilePreviewMetaLine({ items }: { items: ReactNode[] }) {
  const shown = items.filter(Boolean);
  if (!shown.length) return null;
  return (
    <div className="mobile-preview-meta-line flex flex-wrap items-baseline gap-x-[7px] gap-y-1 font-mono text-[12.5px] tabular-nums text-atc-text">
      {shown.map((item, index) => (
        <span key={index} className="inline-flex items-baseline gap-[7px]">
          {index > 0 ? (
            <span aria-hidden="true" className="text-atc-faint">
              ·
            </span>
          ) : null}
          {item}
        </span>
      ))}
    </div>
  );
}
