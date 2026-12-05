import { useEffect, useLayoutEffect, useRef } from "react";
import { Glass } from "glisse";
import {
  GLISSE_SLIDE,
  createPillMotion,
  type PillMotion,
  type Spring,
} from "./pillMotion";

const BACKLIGHT: Spring = { stiffness: 640, damping: 44 };

/**
 * A clear Glisse glass pill over the selected item of a row, with a soft
 * light behind that item's label. The glass bends the light and the label
 * under it. Render it as a direct child of the row; it follows the sibling
 * marked `aria-selected="true"`.
 */
export default function GlowPill({
  activeKey,
  layoutKey = "",
}: {
  activeKey: string;
  layoutKey?: string;
}) {
  const lightRef = useRef<HTMLSpanElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const motionsRef = useRef<PillMotion[] | null>(null);
  const placedKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const light = lightRef.current;
    const pill = pillRef.current;
    const container = pill?.parentElement;
    if (!light || !pill || !container) return;
    const motions = (motionsRef.current ??= [
      createPillMotion(light, BACKLIGHT),
      createPillMotion(pill, GLISSE_SLIDE),
    ]);
    const place = (instant: boolean) => {
      const item = container.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
      light.hidden = pill.hidden = !item;
      if (!item) return;
      for (const motion of motions) {
        motion.moveTo(item.offsetLeft, item.offsetWidth, instant);
      }
    };
    const instant =
      placedKeyRef.current === null || placedKeyRef.current === activeKey;
    placedKeyRef.current = activeKey;
    place(instant);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(container);
    for (const child of container.children) observer.observe(child);
    return () => observer.disconnect();
  }, [activeKey, layoutKey]);

  useEffect(
    () => () => motionsRef.current?.forEach((motion) => motion.stop()),
    [],
  );

  return (
    <>
      <span
        ref={lightRef}
        aria-hidden="true"
        className="glow-pill-light"
      />
      <Glass
        ref={pillRef}
        variant="clear"
        data-glisse-refraction="on"
        aria-hidden="true"
        className="glow-pill"
      />
    </>
  );
}
