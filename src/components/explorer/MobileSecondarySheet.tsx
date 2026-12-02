import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FocusEvent,
  type ReactNode,
} from "react";
import { Sheet, type SheetSnapPoint } from "glisse";
import {
  MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
  MOBILE_SECONDARY_SHEET_EXPANDED_SNAP,
  MOBILE_SECONDARY_SHEET_SNAP_POINTS,
  resolveMobileSecondarySheetViewportMetrics,
} from "@/features/airport/explorer/mobileSecondaryViewModel";

type MobileSecondarySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ariaLabel: string;
  children: ReactNode;
};

type ViewportSnapshot = {
  innerHeight: number;
  visualHeight: number;
  visualOffsetTop: number;
};

function readViewportSnapshot(): ViewportSnapshot {
  if (typeof window === "undefined") {
    return { innerHeight: 844, visualHeight: 844, visualOffsetTop: 0 };
  }
  const innerHeight = window.innerHeight || 844;
  const visualViewport = window.visualViewport;
  return {
    innerHeight,
    visualHeight: visualViewport?.height || innerHeight,
    visualOffsetTop: visualViewport?.offsetTop || 0,
  };
}

export default function MobileSecondarySheet({
  open,
  onOpenChange,
  ariaLabel,
  children,
}: MobileSecondarySheetProps) {
  const [activeSnapPoint, setActiveSnapPoint] = useState<SheetSnapPoint | null>(
    MOBILE_SECONDARY_SHEET_DEFAULT_SNAP,
  );
  const [viewport, setViewport] = useState<ViewportSnapshot>(
    readViewportSnapshot,
  );

  useEffect(() => {
    if (!open) {
      setActiveSnapPoint(MOBILE_SECONDARY_SHEET_DEFAULT_SNAP);
      return undefined;
    }

    const syncViewport = () => {
      const next = readViewportSnapshot();
      setViewport((current) =>
        current.innerHeight === next.innerHeight &&
        Math.round(current.visualHeight) === Math.round(next.visualHeight) &&
        Math.round(current.visualOffsetTop) === Math.round(next.visualOffsetTop)
          ? current
          : next,
      );
    };

    syncViewport();
    const visualViewport = window.visualViewport;
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncViewport)
        : null;
    resizeObserver?.observe(document.documentElement);
    window.addEventListener("resize", syncViewport, { passive: true });
    visualViewport?.addEventListener("resize", syncViewport, { passive: true });
    visualViewport?.addEventListener("scroll", syncViewport, { passive: true });
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncViewport);
      visualViewport?.removeEventListener("resize", syncViewport);
      visualViewport?.removeEventListener("scroll", syncViewport);
    };
  }, [open]);

  const metrics = useMemo(
    () =>
      resolveMobileSecondarySheetViewportMetrics({
        innerHeight: viewport.innerHeight,
        visualViewportHeight: viewport.visualHeight,
        visualViewportOffsetTop: viewport.visualOffsetTop,
        activeSnapPoint,
      }),
    [activeSnapPoint, viewport],
  );

  const handleFocusCapture = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement &&
        target.type !== "checkbox" &&
        target.type !== "radio"
      ) {
        setActiveSnapPoint(MOBILE_SECONDARY_SHEET_EXPANDED_SNAP);
      }
    },
    [],
  );

  const viewportStyle = useMemo(
    () =>
      ({
        "--mobile-sheet-visible-height": `${metrics.visibleSheetHeightPx}px`,
      }) as CSSProperties,
    [metrics.visibleSheetHeightPx],
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      aria-label={ariaLabel}
      snapPoints={[...MOBILE_SECONDARY_SHEET_SNAP_POINTS]}
      activeSnapPoint={metrics.effectiveSnapPoint}
      setActiveSnapPoint={setActiveSnapPoint}
      fadeFromIndex={0}
      fullWidth
      handle
      className="mobile-secondary-sheet"
    >
      <div
        tabIndex={-1}
        autoFocus
        data-ui="mobile-secondary-sheet-viewport"
        data-keyboard-open={metrics.keyboardOpen ? "true" : undefined}
        data-snap={String(metrics.effectiveSnapPoint)}
        style={viewportStyle}
        onFocusCapture={handleFocusCapture}
        className="mobile-secondary-sheet__viewport"
      >
        {children}
      </div>
    </Sheet>
  );
}
