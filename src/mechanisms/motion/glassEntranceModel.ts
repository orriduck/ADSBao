export type GlassEntrancePhase = "idle" | "entering" | "settling" | "done";

export type GlassEntranceEvent = "mount" | "ready" | "settled" | "expire";

export const GLASS_ENTRANCE_ATTRIBUTE = "data-glass-entrance";

export const GLASS_ENTRANCE_SETTLE_MS = 700;

export const GLASS_ENTRANCE_MAX_WAIT_MS = 20_000;

const TRANSITIONS: Record<
  GlassEntrancePhase,
  Partial<Record<GlassEntranceEvent, GlassEntrancePhase>>
> = {
  idle: { mount: "entering" },
  entering: { ready: "settling", expire: "done" },
  settling: { settled: "done", expire: "done" },
  done: {},
};

export function nextGlassEntrancePhase(
  phase: GlassEntrancePhase,
  event: GlassEntranceEvent,
): GlassEntrancePhase {
  return TRANSITIONS[phase][event] ?? phase;
}

export function isGlassEntranceOpen(phase: GlassEntrancePhase) {
  return phase === "entering" || phase === "settling";
}
