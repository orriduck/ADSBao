import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

type IslandPhase = "closed" | "open" | "closing";

const SPRING_EASING =
  "linear(0, 0.071, 0.228, 0.408, 0.578, 0.72, 0.829, 0.908, 0.961, 0.993, 1.01, 1.018, 1.02, 1.018, 1.015, 1.011, 1.008, 1.005, 1.003, 1.002, 1.001, 1)";
const SETTLE_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const COLLAPSE_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const EXPAND_MS = 520;
const COLLAPSE_MS = 340;
const CONTENT_SELECTOR =
  ":scope > .mobile-status-card__header, :scope > .mobile-status-card__strip";

function springEasing() {
  return typeof CSS !== "undefined" &&
    CSS.supports("transition-timing-function", SPRING_EASING)
    ? SPRING_EASING
    : SETTLE_EASING;
}

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

function pillClipPath(card: DOMRect, pill: DOMRect) {
  const top = Math.max(0, pill.top - card.top);
  const right = Math.max(0, card.right - pill.right);
  const bottom = Math.max(0, card.bottom - pill.bottom);
  const left = Math.max(0, pill.left - card.left);
  return `inset(${top}px ${right}px ${bottom}px ${left}px round ${pill.height / 2}px)`;
}

const OPEN_CLIP_PATH = "inset(-36px round 62px)";

function buildAnimations(
  phase: Exclude<IslandPhase, "closed">,
  card: HTMLElement,
  pill: HTMLElement,
  backdrop: HTMLElement | null,
) {
  const expanding = phase === "open";
  const content = Array.from(card.querySelectorAll<HTMLElement>(CONTENT_SELECTOR));
  const ordered = <T,>(frames: [T, T]) => (expanding ? frames : [frames[1], frames[0]]);

  if (prefersReducedMotion()) {
    const fade = ordered([{ opacity: 0 }, { opacity: 1 }]);
    return [
      card.animate(fade, { duration: 160, easing: "ease-out", fill: "both" }),
      ...(backdrop ? [backdrop.animate(fade, { duration: 160, fill: "both" })] : []),
      pill.animate(ordered([{ opacity: 1 }, { opacity: 0 }]), { duration: 160, fill: "both" }),
    ];
  }

  const cardRect = card.getBoundingClientRect();
  const pillRect = pill.getBoundingClientRect();
  card.style.transformOrigin = `${pillRect.left + pillRect.width / 2 - cardRect.left}px ${
    pillRect.top + pillRect.height / 2 - cardRect.top
  }px`;

  const shape = card.animate(
    ordered([
      { clipPath: pillClipPath(cardRect, pillRect), transform: "scale(0.97)" },
      { clipPath: OPEN_CLIP_PATH, transform: "none" },
    ]),
    expanding
      ? { duration: EXPAND_MS, easing: springEasing(), fill: "both" }
      : { duration: COLLAPSE_MS, easing: COLLAPSE_EASING, fill: "both" },
  );

  const contentFrames = ordered([
    { opacity: 0, transform: "translate3d(0, -4px, 0) scale(0.98)" },
    { opacity: 1, transform: "none" },
  ]);
  const contentTiming: KeyframeAnimationOptions = expanding
    ? { duration: 300, delay: 90, easing: SETTLE_EASING, fill: "both" }
    : { duration: 100, easing: "ease-in", fill: "both" };

  return [
    shape,
    ...content.map((node) => node.animate(contentFrames, contentTiming)),
    pill.animate(
      ordered([{ opacity: 1 }, { opacity: 0 }]),
      expanding
        ? { duration: 160, easing: "ease-out", fill: "both" }
        : { duration: 200, delay: COLLAPSE_MS - 200, easing: "ease-out", fill: "both" },
    ),
    ...(backdrop
      ? [
          backdrop.animate(ordered([{ opacity: 0 }, { opacity: 1 }]), {
            duration: expanding ? 220 : COLLAPSE_MS - 40,
            easing: "ease-out",
            fill: "both",
          }),
        ]
      : []),
  ];
}

export function useStatusIslandMorph() {
  const pillRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const animationsRef = useRef<Animation[]>([]);
  const [phase, setPhase] = useState<IslandPhase>("closed");
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const cancelAnimations = useCallback(() => {
    animationsRef.current.forEach((animation) => animation.cancel());
    animationsRef.current = [];
    if (cardRef.current) cardRef.current.style.transformOrigin = "";
  }, []);

  useLayoutEffect(() => {
    if (phase === "closed") {
      cancelAnimations();
      return;
    }

    const card = cardRef.current;
    const pill = pillRef.current;
    if (!card || !pill || typeof card.animate !== "function") {
      if (phase === "closing") setPhase("closed");
      return;
    }

    const [shape] = animationsRef.current;
    if (shape?.playState === "running") {
      animationsRef.current.forEach((animation) => animation.reverse());
    } else {
      cancelAnimations();
      animationsRef.current = buildAnimations(phase, card, pill, backdropRef.current);
    }

    if (phase === "closing") {
      animationsRef.current[0]?.finished
        .then(() => {
          if (phaseRef.current === "closing") setPhase("closed");
        })
        .catch(() => {});
    }
  }, [cancelAnimations, phase]);

  useEffect(() => cancelAnimations, [cancelAnimations]);

  const collapse = useCallback(() => {
    setPhase((current) => (current === "open" ? "closing" : current));
  }, []);

  const toggle = useCallback(() => {
    setPhase((current) => (current === "open" ? "closing" : "open"));
  }, []);

  const dismiss = useCallback(() => {
    setPhase("closed");
  }, []);

  return {
    pillRef,
    cardRef,
    backdropRef,
    mounted: phase !== "closed",
    expanded: phase === "open",
    collapse,
    toggle,
    dismiss,
  };
}
