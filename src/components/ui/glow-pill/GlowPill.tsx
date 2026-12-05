import { useEffect, useLayoutEffect, useRef } from "react";
import { Glass } from "glisse";
import { cn } from "@/lib/utils";
import { createPillMotion, type PillMotion } from "./pillMotion";

/**
 * A lit Glisse glass pill that sits behind the selected item of a row and
 * springs to the next one. Render it as a direct child of the row; it follows
 * the sibling marked `aria-selected="true"`.
 */
export default function GlowPill({
  activeKey,
  layoutKey = "",
  className,
}: {
  activeKey: string;
  layoutKey?: string;
  className?: string;
}) {
  const pillRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<PillMotion | null>(null);
  const placedKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const pill = pillRef.current;
    const container = pill?.parentElement;
    if (!pill || !container) return;
    const motion = (motionRef.current ??= createPillMotion(pill));
    const place = (instant: boolean) => {
      const item = container.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
      pill.hidden = !item;
      if (item) motion.moveTo(item.offsetLeft, item.offsetWidth, instant);
    };
    const instant = placedKeyRef.current === null || placedKeyRef.current === activeKey;
    placedKeyRef.current = activeKey;
    place(instant);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(container);
    for (const child of container.children) observer.observe(child);
    return () => observer.disconnect();
  }, [activeKey, layoutKey]);

  useEffect(() => () => motionRef.current?.stop(), []);

  return (
    <Glass
      ref={pillRef}
      aria-hidden="true"
      className={cn("glow-pill", className)}
    />
  );
}
