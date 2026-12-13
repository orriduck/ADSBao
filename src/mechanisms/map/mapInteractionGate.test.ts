import { describe, expect, it, vi } from "vitest";
import {
  isMapInteracting,
  notifyMapContinuousInteraction,
  subscribeMapInteractionGate,
} from "./mapInteractionGate";

function createFakeMap() {
  const handlers = new Map<string, Set<() => void>>();
  return {
    on(events: string, fn: () => void) {
      for (const name of events.split(/\s+/).filter(Boolean)) {
        if (!handlers.has(name)) handlers.set(name, new Set());
        handlers.get(name)!.add(fn);
      }
    },
    off(events: string, fn: () => void) {
      for (const name of events.split(/\s+/).filter(Boolean)) {
        handlers.get(name)?.delete(fn);
      }
    },
    fire(name: string) {
      for (const fn of handlers.get(name) ?? []) fn();
    },
  };
}

describe("mapInteractionGate", () => {
  it("coalesces rapid zoomstart/zoomend bursts into one start and one settle", () => {
    vi.useFakeTimers();
    const map = createFakeMap();
    const onStart = vi.fn();
    const onSettle = vi.fn();

    const unsub = subscribeMapInteractionGate(map, { onStart, onSettle });
    expect(isMapInteracting(map)).toBe(false);

    // Simulate 5 consecutive continuous-zoom frames (16ms apart)
    for (let i = 0; i < 5; i += 1) {
      notifyMapContinuousInteraction(map);
      map.fire("zoomstart");
      map.fire("zoomend");
      vi.advanceTimersByTime(16);
    }

    expect(isMapInteracting(map)).toBe(true);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onSettle).toHaveBeenCalledTimes(0);

    // Settle fires once after quiet window
    vi.advanceTimersByTime(150);
    expect(isMapInteracting(map)).toBe(false);
    expect(onSettle).toHaveBeenCalledTimes(1);

    unsub();
    vi.useRealTimers();
  });
});
