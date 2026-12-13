import { describe, expect, it, vi } from "vitest";
import {
  resolveThemeTransitionOrigin,
  runThemeTransition,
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
});
