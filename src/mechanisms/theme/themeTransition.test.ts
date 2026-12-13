import { describe, expect, it, vi } from "vitest";
import {
  isThemeTransitionActive,
  resolveThemeTransitionOrigin,
  runThemeTransition,
  whenThemeTransitionIdle,
} from "./themeTransition";

describe("themeTransition", () => {
  it("computes radial maxRadius covering the farthest corner from a fresh pointer origin", () => {
    const origin = resolveThemeTransitionOrigin(
      1440,
      900,
      { x: 1400, y: 860, at: 1000 },
      1200,
    );
    expect(origin.x).toBe(1400);
    expect(origin.y).toBe(860);
    expect(origin.maxRadius).toBeCloseTo(Math.hypot(1400, 860), 2);
  });

  it("falls back to bottom-center origin when pointer sample is stale", () => {
    const origin = resolveThemeTransitionOrigin(
      1000,
      800,
      { x: 50, y: 50, at: 0 },
      5000,
    );
    expect(origin.x).toBe(500);
    expect(origin.y).toBe(752);
  });

  it("skips view transition and runs apply synchronously when resolved theme does not change", () => {
    const apply = vi.fn();
    runThemeTransition({
      willChangeResolvedTheme: false,
      apply,
    });
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("cancels an in-flight view transition cleanly on rapid toggles and clears dataset after finish", async () => {
    const origDoc = (globalThis as any).document;
    const origWin = (globalThis as any).window;
    const skipFirst = vi.fn();
    const animate = vi.fn(() => ({ cancel: vi.fn() }));
    const dataset: Record<string, string> = {};
    let resolveFirstFinished!: () => void;
    let resolveSecondFinished!: () => void;
    let callCount = 0;

    (globalThis as any).window = {
      innerWidth: 1200,
      innerHeight: 800,
      matchMedia: () => ({ matches: false }),
      setTimeout: (cb: () => void) => {
        cb();
        return 1;
      },
      clearTimeout: vi.fn(),
      requestAnimationFrame: (cb: () => void) => {
        cb();
        return 1;
      },
    };
    (globalThis as any).document = {
      documentElement: { dataset, animate },
      querySelectorAll: () => [],
      querySelector: () => null,
      startViewTransition(cb: () => void | Promise<void>) {
        callCount += 1;
        void cb();
        if (callCount === 1) {
          return {
            ready: Promise.resolve(),
            finished: new Promise<void>((r) => {
              resolveFirstFinished = r;
            }),
            skipTransition: skipFirst,
          };
        }
        return {
          ready: Promise.resolve(),
          finished: new Promise<void>((r) => {
            resolveSecondFinished = r;
          }),
          skipTransition: vi.fn(),
        };
      },
    };

    try {
      const deferred = vi.fn();
      runThemeTransition({ willChangeResolvedTheme: true, apply: vi.fn() });
      expect(dataset.themeTransition).toBe("radial");
      expect(isThemeTransitionActive()).toBe(true);
      whenThemeTransitionIdle(deferred);
      expect(deferred).not.toHaveBeenCalled();

      // Second rapid toggle cancels the first transition
      runThemeTransition({ willChangeResolvedTheme: true, apply: vi.fn() });
      expect(skipFirst).toHaveBeenCalledTimes(1);
      expect(dataset.themeTransition).toBe("radial");

      // Stale first transition resolving must NOT clear the active second transition's attribute
      resolveFirstFinished();
      await Promise.resolve();
      expect(dataset.themeTransition).toBe("radial");
      expect(deferred).not.toHaveBeenCalled();

      // Second transition finishing cleans up the dataset and flushes deferred map work
      resolveSecondFinished();
      await new Promise((r) => setTimeout(r, 0));
      expect(dataset.themeTransition).toBeUndefined();
      expect(isThemeTransitionActive()).toBe(false);
      expect(deferred).toHaveBeenCalledTimes(1);
    } finally {
      (globalThis as any).document = origDoc;
      (globalThis as any).window = origWin;
    }
  });
});
