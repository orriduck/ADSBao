import { useEffect, useLayoutEffect, useRef } from "react";
import {
  GLASS_ENTRANCE_ATTRIBUTE,
  GLASS_ENTRANCE_MAX_WAIT_MS,
  GLASS_ENTRANCE_SETTLE_MS,
  isGlassEntranceOpen,
  nextGlassEntrancePhase,
  type GlassEntranceEvent,
  type GlassEntrancePhase,
} from "@/mechanisms/motion/glassEntranceModel";

let activeOwner: symbol | null = null;

function writeAttribute(owner: symbol, phase: GlassEntrancePhase) {
  const root = document.documentElement;
  if (isGlassEntranceOpen(phase)) {
    activeOwner = owner;
    root.setAttribute(GLASS_ENTRANCE_ATTRIBUTE, "");
  } else if (activeOwner === owner) {
    activeOwner = null;
    root.removeAttribute(GLASS_ENTRANCE_ATTRIBUTE);
  }
}

export function useGlassEntrance(ready: boolean) {
  const ownerRef = useRef<symbol>(Symbol("glass-entrance"));
  const phaseRef = useRef<GlassEntrancePhase>("idle");
  const timersRef = useRef<number[]>([]);

  const dispatchRef = useRef((event: GlassEntranceEvent) => {
    const next = nextGlassEntrancePhase(phaseRef.current, event);
    if (next === phaseRef.current) return;
    phaseRef.current = next;
    writeAttribute(ownerRef.current, next);
  });

  useLayoutEffect(() => {
    const dispatch = dispatchRef.current;
    const owner = ownerRef.current;
    const timers = timersRef.current;
    dispatch("mount");
    timers.push(window.setTimeout(() => dispatch("expire"), GLASS_ENTRANCE_MAX_WAIT_MS));
    return () => {
      timers.splice(0).forEach((timer) => window.clearTimeout(timer));
      phaseRef.current = "idle";
      writeAttribute(owner, "idle");
    };
  }, []);

  useEffect(() => {
    if (!ready || phaseRef.current !== "entering") return;
    const dispatch = dispatchRef.current;
    dispatch("ready");
    timersRef.current.push(
      window.setTimeout(() => dispatch("settled"), GLASS_ENTRANCE_SETTLE_MS),
    );
  }, [ready]);
}
