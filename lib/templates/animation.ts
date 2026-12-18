export type SmoothnessPreset = "snappy" | "smooth" | "silky";
export type AnimationSyncMode = "design" | "speech";
export type EasingPreset =
  | "linear"
  | "ease-out"
  | "ease-in-out"
  | "snappy"
  | "overshoot"
  | "spring"
  | "custom";

export type TierEntranceType =
  | "none"
  | "fade"
  | "rise"
  | "drop"
  | "slide-left"
  | "slide-right"
  | "pop"
  | "blur-in"
  | "typewriter"
  | "letter-by-letter"
  | "word-by-word";

export type TierExitType = "none" | "fade" | "sink" | "scale-out";
export type GlowPulseMode = "off" | "pulse" | "breathe";

export interface TierAnimationConfig {
  entrance: TierEntranceType;
  exit: TierExitType;
  durationMs: number;
  delayMs: number;
}

export interface AnimationConfig {
  smoothness: SmoothnessPreset;
  syncMode: AnimationSyncMode;
  speed: number;
  startDelayMs: number;
  wordStaggerMs: number;
  holdTimeMs: number;
  durationCapMs: number;
  kicker: TierAnimationConfig;
  hero: TierAnimationConfig;
  tail: TierAnimationConfig;
  distancePx: number;
  startScale: number;
  rotationDeg: number;
  blurPx: number;
  overshoot: number;
  springTension: number;
  springDamping: number;
  easingPreset: EasingPreset;
  bezier: [number, number, number, number];
  motionBlurSubframes: number;
  glowMode: GlowPulseMode;
  shakeEmphasis: boolean;
  highlightTransitionMs: number;
}

export const EASING_PRESET_BEZIERS: Record<Exclude<EasingPreset, "spring" | "custom">, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  "ease-out": [0, 0, 0.2, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
  snappy: [0.16, 1, 0.3, 1],
  overshoot: [0.34, 1.56, 0.64, 1],
};

export const DEFAULT_ANIMATION_CONFIG: AnimationConfig = {
  smoothness: "smooth",
  syncMode: "speech",
  speed: 1,
  startDelayMs: 0,
  wordStaggerMs: 70,
  holdTimeMs: 400,
  durationCapMs: 6000,
  kicker: { entrance: "fade", exit: "fade", durationMs: 240, delayMs: 0 },
  hero: { entrance: "rise", exit: "fade", durationMs: 340, delayMs: 80 },
  tail: { entrance: "rise", exit: "fade", durationMs: 260, delayMs: 180 },
  distancePx: 18,
  startScale: 0.85,
  rotationDeg: 0,
  blurPx: 6,
  overshoot: 0.15,
  springTension: 220,
  springDamping: 18,
  easingPreset: "snappy",
  bezier: [0.16, 1, 0.3, 1],
  motionBlurSubframes: 1,
  glowMode: "off",
  shakeEmphasis: false,
  highlightTransitionMs: 110,
};

export const SMOOTHNESS_PRESETS: Record<SmoothnessPreset, Partial<AnimationConfig>> = {
  snappy: {
    smoothness: "snappy",
    speed: 1.25,
    wordStaggerMs: 45,
    easingPreset: "snappy",
    bezier: [0.16, 1, 0.3, 1],
    kicker: { entrance: "pop", exit: "fade", durationMs: 180, delayMs: 0 },
    hero: { entrance: "pop", exit: "scale-out", durationMs: 220, delayMs: 50 },
    tail: { entrance: "rise", exit: "fade", durationMs: 180, delayMs: 100 },
  },
  smooth: {
    smoothness: "smooth",
    speed: 1,
    wordStaggerMs: 70,
    easingPreset: "ease-out",
    bezier: [0, 0, 0.2, 1],
    kicker: { entrance: "fade", exit: "fade", durationMs: 240, delayMs: 0 },
    hero: { entrance: "rise", exit: "fade", durationMs: 340, delayMs: 80 },
    tail: { entrance: "rise", exit: "fade", durationMs: 260, delayMs: 180 },
  },
  silky: {
    smoothness: "silky",
    speed: 0.85,
    wordStaggerMs: 95,
    easingPreset: "spring",
    springTension: 180,
    springDamping: 20,
    kicker: { entrance: "blur-in", exit: "fade", durationMs: 340, delayMs: 0 },
    hero: { entrance: "rise", exit: "fade", durationMs: 460, delayMs: 110 },
    tail: { entrance: "fade", exit: "fade", durationMs: 360, delayMs: 230 },
  },
};

function cubicAt(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

function cubicSlope(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * p1 + 6 * inv * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

/**
 * Evaluate a cubic-bezier(x1, y1, x2, y2) curve at normalized time x in [0, 1].
 */
export function solveCubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x1 === y1 && x2 === y2) return x;

  let t = x;
  for (let i = 0; i < 6; i++) {
    const err = cubicAt(t, x1, x2) - x;
    const slope = cubicSlope(t, x1, x2);
    if (Math.abs(err) < 1e-5) break;
    if (Math.abs(slope) < 1e-5) break;
    t = Math.max(0, Math.min(1, t - err / slope));
  }
  return cubicAt(t, y1, y2);
}

/**
 * Evaluate damped spring oscillator at normalized time t in [0, 1].
 */
export function evaluateSpring(tension: number, damping: number, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const omega = Math.sqrt(Math.max(10, tension)) * 0.42;
  const zeta = Math.max(0.15, Math.min(1.5, damping / (2 * Math.sqrt(Math.max(10, tension)) * 0.42)));
  const decay = Math.exp(-zeta * omega * t);
  if (zeta < 1) {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - decay * (Math.cos(wd * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * t));
  }
  return 1 - decay * (1 + omega * t);
}

export function evaluateEasing(config: AnimationConfig, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (config.easingPreset === "spring") {
    return evaluateSpring(config.springTension, config.springDamping, clamped);
  }
  const [x1, y1, x2, y2] =
    config.easingPreset === "custom"
      ? config.bezier
      : EASING_PRESET_BEZIERS[config.easingPreset];
  return solveCubicBezier(x1, y1, x2, y2, clamped);
}

export interface TierMotionState {
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  rotateDeg: number;
  blurPx: number;
  revealRatio: number;
}

/**
 * Pure time-based evaluation for any tier (kicker, hero, tail) at `elapsedMs`.
 */
export function evaluateTierMotion(
  tier: TierAnimationConfig,
  elapsedMs: number,
  segmentDurationMs: number,
  config: AnimationConfig
): TierMotionState {
  const speed = Math.max(0.25, config.speed || 1);
  const startMs = config.startDelayMs + tier.delayMs;
  const entDur = Math.max(16, tier.durationMs / speed);
  const localMs = elapsedMs - startMs;

  if (localMs < 0) {
    return {
      opacity: tier.entrance === "none" ? 1 : 0,
      translateX: 0,
      translateY: 0,
      scale: 1,
      rotateDeg: 0,
      blurPx: 0,
      revealRatio: tier.entrance === "none" ? 1 : 0,
    };
  }

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;
  let scale = 1;
  let rotateDeg = 0;
  let blurPx = 0;
  let revealRatio = 1;

  if (tier.entrance !== "none" && localMs < entDur) {
    const rawT = localMs / entDur;
    const eased = evaluateEasing(config, rawT);
    const inv = 1 - eased;

    switch (tier.entrance) {
      case "fade":
        opacity = Math.max(0, Math.min(1, eased));
        break;
      case "rise":
        opacity = Math.max(0, Math.min(1, rawT * 1.4));
        translateY = inv * config.distancePx;
        break;
      case "drop":
        opacity = Math.max(0, Math.min(1, rawT * 1.4));
        translateY = -inv * config.distancePx;
        break;
      case "slide-left":
        opacity = Math.max(0, Math.min(1, rawT * 1.4));
        translateX = inv * config.distancePx * 1.5;
        break;
      case "slide-right":
        opacity = Math.max(0, Math.min(1, rawT * 1.4));
        translateX = -inv * config.distancePx * 1.5;
        break;
      case "pop":
        opacity = Math.max(0, Math.min(1, rawT * 1.8));
        scale = config.startScale + (1 - config.startScale) * eased;
        break;
      case "blur-in":
        opacity = Math.max(0, Math.min(1, eased));
        blurPx = Math.max(0, inv * config.blurPx);
        break;
      case "typewriter":
      case "letter-by-letter":
      case "word-by-word":
        revealRatio = Math.max(0, Math.min(1, rawT));
        break;
    }
    rotateDeg = inv * config.rotationDeg;
  }

  // Exit phase near end of segment
  const exitDur = Math.min(entDur, 220 / speed);
  const cappedEndMs = Math.min(segmentDurationMs, config.durationCapMs + config.holdTimeMs);
  const remainingMs = cappedEndMs - elapsedMs;
  if (tier.exit !== "none" && remainingMs < exitDur) {
    const exitT = Math.max(0, Math.min(1, 1 - remainingMs / Math.max(16, exitDur)));
    if (tier.exit === "fade") {
      opacity *= 1 - exitT;
    } else if (tier.exit === "sink") {
      opacity *= 1 - exitT;
      translateY += exitT * config.distancePx * 0.7;
    } else if (tier.exit === "scale-out") {
      opacity *= 1 - exitT;
      scale *= 1 - exitT * 0.25;
    }
  }

  return {
    opacity: Math.max(0, Math.min(1, opacity)),
    translateX,
    translateY,
    scale,
    rotateDeg,
    blurPx,
    revealRatio,
  };
}
