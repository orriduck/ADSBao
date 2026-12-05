import {
  useEffect,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  GLISSE_SLIDE,
  createSpringValue,
} from "@/components/ui/glass-lens/lensMotion";
import {
  resolveSwipeAxis,
  resolveSwipeIndex,
  resolveSwipeTrackX,
  resolveSwipeVelocity,
  type SwipeSample,
} from "./airspacePagerModel";

type Gesture = {
  pointerId: number;
  x0: number;
  y0: number;
  trackX0: number;
  fromIndex: number;
  axis: "x" | "y" | null;
  samples: SwipeSample[];
};

/**
 * One page per overlapping airspace. A horizontal drag moves the pages under
 * the finger; on release they spring (Glisse slide) to the settled page and
 * the selection follows. Vertical drags stay with the browser (pan-y).
 */
export default function AirspaceSwipeDeck({
  airspaces,
  activeIndex,
  onSelectIndex,
  renderPage,
}: {
  airspaces: Record<string, any>[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  renderPage: (airspace: Record<string, any>) => ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const springRef = useRef<ReturnType<typeof createSpringValue> | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const suppressClickRef = useRef(false);
  const placedRef = useRef(false);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const count = airspaces.length;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const spring = (springRef.current ??= createSpringValue(GLISSE_SLIDE, (x) => {
      track.style.transform = `translate3d(${x}px, 0, 0)`;
    }));
    const fitHeight = () => {
      const page = track.children[activeIndexRef.current] as HTMLElement | undefined;
      if (page) viewport.style.height = `${page.offsetHeight}px`;
    };
    const target = -activeIndex * viewport.clientWidth;
    if (!placedRef.current) {
      spring.set(target);
      fitHeight();
      placedRef.current = true;
      requestAnimationFrame(() => viewport.setAttribute("data-placed", "true"));
    } else if (!gestureRef.current?.axis) {
      spring.springTo(target);
      fitHeight();
    }
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!gestureRef.current?.axis) {
        spring.set(-activeIndexRef.current * viewport.clientWidth);
      }
      fitHeight();
    });
    observer.observe(viewport);
    Array.from(track.children).forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [activeIndex, count]);

  useEffect(() => () => springRef.current?.stop(), []);

  const finish = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    const viewport = viewportRef.current;
    if (gesture.axis !== "x" || !viewport) return;
    viewport.removeAttribute("data-dragging");
    viewport.releasePointerCapture?.(event.pointerId);
    suppressClickRef.current = true;
    const width = viewport.clientWidth;
    const velocity = resolveSwipeVelocity(gesture.samples);
    const index = cancelled
      ? gesture.fromIndex
      : resolveSwipeIndex({
          fromIndex: gesture.fromIndex,
          count,
          dx: event.clientX - gesture.x0,
          velocity,
          width,
        });
    springRef.current?.springTo(-index * width, cancelled ? 0 : velocity * 1000);
    if (index !== activeIndexRef.current) onSelectIndex(index);
  };

  if (count < 2) return <>{airspaces[0] ? renderPage(airspaces[0]) : null}</>;

  return (
    <div
      ref={viewportRef}
      className="airspace-swipe-deck"
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        suppressClickRef.current = false;
        gestureRef.current = {
          pointerId: event.pointerId,
          x0: event.clientX,
          y0: event.clientY,
          trackX0: springRef.current?.value() ?? 0,
          fromIndex: activeIndexRef.current,
          axis: null,
          samples: [{ t: event.timeStamp, x: event.clientX }],
        };
      }}
      onPointerMove={(event) => {
        const gesture = gestureRef.current;
        const viewport = viewportRef.current;
        if (!gesture || gesture.pointerId !== event.pointerId || !viewport) return;
        const dx = event.clientX - gesture.x0;
        if (!gesture.axis) {
          gesture.axis = resolveSwipeAxis(dx, event.clientY - gesture.y0);
          if (gesture.axis === "y") {
            gestureRef.current = null;
            return;
          }
          if (!gesture.axis) return;
          springRef.current?.stop();
          gesture.trackX0 = springRef.current?.value() ?? gesture.trackX0;
          gesture.x0 = event.clientX;
          viewport.setPointerCapture?.(event.pointerId);
          viewport.setAttribute("data-dragging", "true");
          window.getSelection()?.removeAllRanges();
        }
        event.preventDefault();
        gesture.samples.push({ t: event.timeStamp, x: event.clientX });
        if (gesture.samples.length > 8) gesture.samples.shift();
        springRef.current?.set(
          resolveSwipeTrackX(
            gesture.trackX0 + event.clientX - gesture.x0,
            count,
            viewport.clientWidth,
          ),
        );
      }}
      onPointerUp={(event) => finish(event, false)}
      onPointerCancel={(event) => finish(event, true)}
      onClickCapture={(event: MouseEvent) => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div ref={trackRef} className="airspace-swipe-track">
        {airspaces.map((airspace, index) => {
          const active = index === activeIndex;
          return (
            <div
              key={String(airspace?.id || airspace?.name || index)}
              className="airspace-swipe-page"
              aria-hidden={active ? undefined : true}
              inert={!active}
            >
              {renderPage(airspace)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
