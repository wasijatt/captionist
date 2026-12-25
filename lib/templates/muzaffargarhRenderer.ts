import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

export interface MuzaffargarhWordState {
  text: string;
  opacity: number;
  translateY: number;
  scale: number;
  rotateDeg: number;
}

export interface MuzaffargarhLayoutState {
  topWords: MuzaffargarhWordState[];
  bottomWords: MuzaffargarhWordState[];
  topColor: string;
  bottomColor: string;
  glowPulse: number;
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Shared two-tier cinematic evaluator for MUZAFFARGARH:
 * - Top line: uppercase condensed Bebas Neue in glowing neon lime-yellow (#E9F83B)
 *   with smooth scale-bloom + breathing glow pulse.
 * - Bottom line: bold slanted brush script (Kaushan Script) in crisp white (#FFFFFF)
 *   with silky word-by-word bottom-to-top glide & gentle settle tilt.
 */
export function computeMuzaffargarhState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): MuzaffargarhLayoutState {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const topColor = style.activeWordColor || template.colors.highlight || "#E9F83B";
  const bottomColor = style.color || template.colors.text || "#FFFFFF";

  if (!words.length) {
    return { topWords: [], bottomWords: [], topColor, bottomColor, glowPulse: 1 };
  }

  // Split like reference: "HELLO AND" (top, 2 words) + "Welcome to Kalakar." (bottom, remaining)
  const topCount = words.length <= 1 ? 1 : words.length === 2 ? 1 : 2;
  const topRaw = words.slice(0, topCount);
  const bottomRaw = words.slice(topCount);

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.75);
  const intensity = Math.max(0.4, style.animationIntensity || template.animation.intensity || 1.15);

  const topDurSec = 0.65 / speed;
  const bottomDurSec = 0.8 / speed;
  const staggerSec = 0.16 / speed;

  const glowPulse = isThumbnail
    ? 1
    : 0.85 + 0.15 * Math.sin(Math.max(0, currentTime - segment.start) * 3.2 * speed);

  const topWords: MuzaffargarhWordState[] = topRaw.map((w, idx) => {
    if (isThumbnail) {
      return { text: w.text.toUpperCase(), opacity: 1, translateY: 0, scale: 1, rotateDeg: 0 };
    }
    const elapsed = currentTime - (segment.start + idx * (staggerSec * 0.8));
    if (elapsed <= 0) {
      return { text: w.text.toUpperCase(), opacity: 0, translateY: -18 * intensity, scale: 0.88, rotateDeg: 0 };
    }
    const p = Math.min(1, elapsed / topDurSec);
    const e = easeOutCubic(p);
    return {
      text: w.text.toUpperCase(),
      opacity: Math.min(1, p / 0.6),
      translateY: (1 - e) * -18 * intensity,
      scale: 0.88 + e * 0.12,
      rotateDeg: 0,
    };
  });

  const bottomBaseStart = segment.start + 0.22 / speed;
  const bottomWords: MuzaffargarhWordState[] = bottomRaw.map((w, idx) => {
    if (isThumbnail) {
      return { text: w.text, opacity: 1, translateY: 0, scale: 1, rotateDeg: 0 };
    }
    const wordStart = Math.max(bottomBaseStart + idx * staggerSec, w.start);
    const elapsed = currentTime - wordStart;
    if (elapsed <= 0) {
      return { text: w.text, opacity: 0, translateY: 26 * intensity, scale: 0.96, rotateDeg: -1.6 };
    }
    const p = Math.min(1, elapsed / bottomDurSec);
    const e = easeOutQuart(p);
    return {
      text: w.text,
      opacity: Math.min(1, p / 0.62),
      translateY: (1 - e) * 26 * intensity,
      scale: 0.96 + e * 0.04,
      rotateDeg: (1 - e) * -1.6,
    };
  });

  return { topWords, bottomWords, topColor, bottomColor, glowPulse };
}
