import { memo, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type AirportListRowProps = {
  /** Optional left code chip. Airport directory rows intentionally omit it. */
  pill?: ReactNode;
  /** A quiet category marker folded into the first row of a directory group. */
  label?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Trailing slot, e.g. a chevron on tappable rows. */
  trailing?: ReactNode;
  /** Vertical placement of the trailing slot. "start" levels it with the
   *  name's first line; "center" (default) centers it in the row. */
  trailingAlign?: "center" | "start";
  /** Selected "best match" search row — differs by color/luminance only. */
  active?: boolean;
  /** First-screen motion grammar for the glyph inside the static 36px rail. */
  railMotionKind?: "code" | "navigation" | "search" | "radar";
  as?: "button" | "a" | "div";
  onClick?: (event?: any) => void;
  className?: string;
} & Record<string, any>;

function AirportListRowBase({
  pill,
  label,
  title,
  subtitle,
  trailing,
  trailingAlign = "center",
  active = false,
  railMotionKind,
  as = "div",
  onClick,
  className,
  ...rest
}: AirportListRowProps) {
  const interactive = as === "button" || as === "a";

  const chip = pill ? (
    <span
      data-motion-kind={railMotionKind}
      data-motion-rail={railMotionKind ? "true" : undefined}
      className={cn(
        "airport-list-row__code inline-flex w-[var(--lr-chip-col,38px)] items-center justify-start self-center",
        "whitespace-nowrap font-mono text-[12px] font-semibold leading-none tracking-[-0.01em]",
        active ? "text-atc-text" : "text-atc-text",
      )}
    >
      <span className="wayfinding-rail-glyph inline-flex items-center justify-start">
        {pill}
      </span>
    </span>
  ) : null;

  const text = (
    <span className="airport-list-row__copy flex min-w-0 flex-col gap-0.5 self-center">
      {label ? (
        <span className="airport-list-row__label font-code text-[9px] uppercase leading-none tracking-[0.06em] text-atc-faint">
          {label}
        </span>
      ) : null}
      <span className="airport-list-row__title truncate text-[13px] font-medium leading-[1.3] text-atc-text">
        {title}
      </span>
      {subtitle ? (
        <span className="airport-list-row__meta truncate text-[11px] leading-[1.3] text-atc-dim">
          {subtitle}
        </span>
      ) : null}
    </span>
  );

  const chevron = (
    <span
      className={cn(
        "flex w-3.5 items-center justify-center transition-transform duration-150",
        trailingAlign === "start" ? "mt-[2px] self-start" : "self-center",
        "text-atc-faint opacity-60",
        interactive && "group-hover:translate-x-0.5 group-hover:opacity-100",
      )}
    >
      {trailing}
    </span>
  );

  const classes = cn(
    "group grid w-full items-center gap-x-2.5",
    pill
      ? "grid-cols-[var(--lr-chip-col,38px)_minmax(0,1fr)_14px]"
      : "grid-cols-[minmax(0,1fr)_14px] pl-10",
    "rounded-[16px] px-3 py-[7px] text-left",
    "transition-colors duration-150",
    active
      ? "bg-[var(--soft-row-selected)]"
      : interactive && "hover:bg-[var(--soft-row-hover)]",
    interactive &&
      "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--atc-signal-accent)]",
    className,
  );

  const Comp = as as any;
  return (
    <Comp
      {...(as === "button" ? { type: "button" } : {})}
      data-active={active ? "true" : undefined}
      data-has-pill={pill ? "true" : "false"}
      data-has-label={label ? "true" : undefined}
      onClick={onClick}
      className={classes}
      {...rest}
    >
      {chip}
      {text}
      {chevron}
    </Comp>
  );
}

export const AirportListRow = memo(AirportListRowBase);
