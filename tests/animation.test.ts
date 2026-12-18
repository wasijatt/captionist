import { describe, expect, it } from "vitest";
import {
  DEFAULT_ANIMATION_CONFIG,
  evaluateEasing,
  evaluateSpring,
  evaluateTierMotion,
  SMOOTHNESS_PRESETS,
  solveCubicBezier,
} from "../lib/templates/animation";

describe("Part 3: Animation timing evaluation & easing", () => {
  it("solves cubic-bezier endpoints and monotonic curves accurately", () => {
    expect(solveCubicBezier(0, 0, 1, 1, 0)).toBe(0);
    expect(solveCubicBezier(0, 0, 1, 1, 0.5)).toBeCloseTo(0.5, 4);
    expect(solveCubicBezier(0, 0, 1, 1, 1)).toBe(1);

    const easeOutMid = solveCubicBezier(0, 0, 0.2, 1, 0.35);
    expect(easeOutMid).toBeGreaterThan(0.5);
    expect(easeOutMid).toBeLessThan(1);
  });

  it("evaluates spring physics and overshoot easing cleanly", () => {
    expect(evaluateSpring(220, 18, 0)).toBe(0);
    expect(evaluateSpring(220, 18, 1)).toBe(1);
    const midSpring = evaluateSpring(260, 12, 0.45);
    expect(midSpring).toBeGreaterThan(0.8);

    const overshootCfg = { ...DEFAULT_ANIMATION_CONFIG, easingPreset: "overshoot" as const };
    expect(evaluateEasing(overshootCfg, 0.6)).toBeGreaterThan(1);
  });

  it("evaluates tier entrance, hold, and exit smoothly by time", () => {
    const cfg = {
      ...DEFAULT_ANIMATION_CONFIG,
      startDelayMs: 100,
      hero: { entrance: "rise" as const, exit: "fade" as const, durationMs: 300, delayMs: 50 },
    };

    // Before startDelay + tier delay (150ms)
    const before = evaluateTierMotion(cfg.hero, 80, 2000, cfg);
    expect(before.opacity).toBe(0);

    // Mid entrance (300ms -> 150ms into 300ms entrance)
    const mid = evaluateTierMotion(cfg.hero, 300, 2000, cfg);
    expect(mid.opacity).toBeGreaterThan(0.5);
    expect(mid.translateY).toBeGreaterThan(0);
    expect(mid.translateY).toBeLessThan(cfg.distancePx);

    // Hold steady state (1000ms)
    const hold = evaluateTierMotion(cfg.hero, 1000, 2000, cfg);
    expect(hold.opacity).toBe(1);
    expect(hold.translateY).toBe(0);

    // Near exit (1950ms of 2000ms)
    const exiting = evaluateTierMotion(cfg.hero, 1950, 2000, cfg);
    expect(exiting.opacity).toBeLessThan(1);
  });

  it("provides Snappy, Smooth, and Silky presets", () => {
    expect(SMOOTHNESS_PRESETS.snappy.speed).toBeGreaterThan(SMOOTHNESS_PRESETS.smooth.speed!);
    expect(SMOOTHNESS_PRESETS.silky.easingPreset).toBe("spring");
  });
});
