import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useI18n } from "@/features/app-shell/i18n/useI18n";
import { cn } from "@/lib/utils";
import {
  GLISSE_SLIDE,
  createLensMotion,
} from "@/components/ui/glass-lens/lensMotion";
import {
  resolveActiveAirspaceIndex,
  resolvePagerKeyIndex,
  resolvePagerPillBox,
  uniqueAirspaces,
} from "./airspacePagerModel";

type AirspacePreviewPagerProps = {
  airspaces?: Record<string, any>[] | null;
  selectedAirspaceId?: string;
  onSelectAirspace?: ((airspaceId: string) => void) | null;
  compact?: boolean;
};

const PILL = { width: 16, height: 6 };
const COMPACT_PILL = { width: 14, height: 5 };

export default function AirspacePreviewPager({
  airspaces = [],
  selectedAirspaceId = "",
  onSelectAirspace = null,
  compact = false,
}: AirspacePreviewPagerProps) {
  const options = uniqueAirspaces(airspaces);
  if (options.length < 2) return null;
  return (
    <Pager
      options={options}
      activeIndex={resolveActiveAirspaceIndex(options, selectedAirspaceId)}
      onSelectAirspace={onSelectAirspace}
      compact={compact}
    />
  );
}

function Pager({
  options,
  activeIndex,
  onSelectAirspace,
  compact,
}: {
  options: Record<string, any>[];
  activeIndex: number;
  onSelectAirspace: ((airspaceId: string) => void) | null;
  compact: boolean;
}) {
  const { t } = useI18n();
  const trackRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const motionRef = useRef<ReturnType<typeof createLensMotion> | null>(null);
  const placedIndexRef = useRef<number | null>(null);
  const count = options.length;

  useLayoutEffect(() => {
    const track = trackRef.current;
    const pill = pillRef.current;
    if (!track || !pill) return;
    const motion = (motionRef.current ??= createLensMotion(pill, GLISSE_SLIDE));
    const place = (instant: boolean) => {
      const slot = track.querySelector<HTMLElement>('[aria-current="true"]');
      if (!slot) return;
      const box = resolvePagerPillBox(
        {
          x: slot.offsetLeft,
          y: slot.offsetTop,
          width: slot.offsetWidth,
          height: slot.offsetHeight,
        },
        (compact ? COMPACT_PILL : PILL).width,
        (compact ? COMPACT_PILL : PILL).height,
      );
      motion.moveTo(box, instant);
    };
    place(placedIndexRef.current === null);
    placedIndexRef.current = activeIndex;
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(track);
    return () => observer.disconnect();
  }, [activeIndex, count, compact]);

  useEffect(() => () => motionRef.current?.stop(), []);

  const selectAtIndex = (index: number) => {
    const id = String(options[index]?.id || "").trim();
    if (id) onSelectAirspace?.(id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = resolvePagerKeyIndex(event.key, activeIndex, count);
    if (next === null) return;
    event.preventDefault();
    selectAtIndex(next);
    const buttons = trackRef.current?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[next]?.focus();
  };

  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={t("preview.airspacePager")}
      onKeyDown={handleKeyDown}
      className={cn("airspace-pager", compact && "airspace-pager--compact")}
    >
      <span ref={pillRef} aria-hidden="true" className="airspace-pager-pill" />
      {options.map((airspace, index) => {
        const id = String(airspace?.id || "").trim();
        const name = String(airspace?.name || "").trim();
        const active = index === activeIndex;
        const position = t("preview.airspacePage", {
          index: index + 1,
          count,
        });
        return (
          <button
            key={id || name}
            type="button"
            aria-label={name ? `${position}: ${name}` : position}
            aria-current={active ? "true" : undefined}
            title={name || undefined}
            onClick={() => selectAtIndex(index)}
            className="airspace-pager-dot"
          >
            <span aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
