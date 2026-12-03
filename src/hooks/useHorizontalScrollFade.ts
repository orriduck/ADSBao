import { useCallback, useEffect, useState } from "react";

export function useHorizontalScrollFade(depKey: unknown = null) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [fade, setFade] = useState({ left: false, right: false });

  const ref = useCallback((element: HTMLElement | null) => {
    setNode(element);
  }, []);

  useEffect(() => {
    if (!node) return undefined;

    const syncFade = () => {
      const maxScroll = Math.max(0, node.scrollWidth - node.clientWidth);
      const nextLeft = maxScroll > 2 && node.scrollLeft > 2;
      const nextRight = maxScroll > 2 && node.scrollLeft < maxScroll - 2;
      setFade((current) =>
        current.left === nextLeft && current.right === nextRight
          ? current
          : { left: nextLeft, right: nextRight },
      );
    };

    syncFade();
    const rafId = window.requestAnimationFrame(syncFade);
    node.addEventListener("scroll", syncFade, { passive: true });
    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncFade)
        : null;
    resizeObserver?.observe(node);

    return () => {
      window.cancelAnimationFrame(rafId);
      node.removeEventListener("scroll", syncFade);
      resizeObserver?.disconnect();
    };
  }, [node, depKey]);

  return {
    ref,
    fadeProps: {
      "data-fade-left": fade.left ? "true" : undefined,
      "data-fade-right": fade.right ? "true" : undefined,
    },
  };
}
