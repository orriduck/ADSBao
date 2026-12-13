import { useEffect, useLayoutEffect, useRef } from "react";
import { Glass } from "glisse";
import { GLISSE_SLIDE, createLensMotion, type Box } from "./lensMotion";

function boxWithin(item: HTMLElement, host: HTMLElement): Box {
  let x = 0;
  let y = 0;
  for (
    let at: HTMLElement | null = item;
    at && at !== host;
    at = at.offsetParent as HTMLElement | null
  ) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, width: item.offsetWidth, height: item.offsetHeight };
}

/**
 * A clear Glisse glass lens over the selected option of a group. It bends and
 * splits the colours of the label under its rim. Render it as a direct child
 * of the group, which needs the `glass-lens-host` class; it follows the
 * descendant matching `selector`.
 */
export default function GlassLens({
  activeKey,
  layoutKey = "",
  selector = '[aria-selected="true"]',
  refract = true,
}: {
  activeKey: string;
  layoutKey?: string;
  selector?: string;
  refract?: boolean;
}) {
  const lensRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<ReturnType<typeof createLensMotion> | null>(null);
  const placedKeyRef = useRef<string | null>(null);

  useLayoutEffect(() => {
    const lens = lensRef.current;
    const host = lens?.parentElement;
    if (!lens || !host) return;
    const motion = (motionRef.current ??= createLensMotion(lens, GLISSE_SLIDE));
    const place = (instant: boolean) => {
      const item = host.querySelector<HTMLElement>(selector);
      lens.hidden = !item;
      if (!item) return;
      const radius = getComputedStyle(item).borderRadius;
      lens.style.borderRadius = parseFloat(radius) > 0 ? radius : "";
      motion.moveTo(boxWithin(item, host), instant);
    };
    const instant =
      placedKeyRef.current === null || placedKeyRef.current === activeKey;
    placedKeyRef.current = activeKey;
    place(instant);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => place(true));
    observer.observe(host);
    for (const child of host.children) observer.observe(child);
    return () => observer.disconnect();
  }, [activeKey, layoutKey, selector]);

  useEffect(() => () => motionRef.current?.stop(), []);

  return (
    <Glass
      ref={lensRef}
      variant="clear"
      data-glisse-refraction={refract ? "on" : "off"}
      aria-hidden="true"
      className="glass-lens"
    />
  );
}
