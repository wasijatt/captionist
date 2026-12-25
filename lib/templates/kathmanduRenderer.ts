import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

export interface KathmanduWordState {
  text: string;
  row: number;
  sizeMultiplier: number;
  isHighlight: boolean;
  color: string;
  opacity: number;
  translateY: number;
}

function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

/**
 * Shared layout + smooth slow bottom-to-top word-by-word animation evaluator
 * for the Kathmandu template (used identically by preview and canvas export).
 */
export function computeKathmanduRows(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): KathmanduWordState[][] {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!words.length) return [];

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.65);
  // Smooth, intentionally slow bottom-to-top glide (~850ms at speed 1.0; ~1.3s at default 0.65x)
  const wordGlideSec = 0.85 / speed;
  const minStaggerSec = 0.28 / speed;
  const glideDistancePx = 38 * Math.max(0.4, style.animationIntensity || template.animation.intensity || 1.2);

  const primaryColor = style.color || template.colors.text || "#FFFFFF";
  const highlightColor = style.activeWordColor || template.colors.highlight || "#E9F83B";

  // Arrange into the signature compact stacked cluster:
  // 5 words -> [2, 2, 1] (e.g. "hello and" / "welcome to" / "kalakar.")
  // 4 words -> [2, 2]
  // 3 words -> [2, 1]
  // 2 words -> [1, 1]
  const rowSizes: number[] =
    words.length === 5
      ? [2, 2, 1]
      : words.length === 4
        ? [2, 2]
        : words.length === 3
          ? [2, 1]
          : words.length === 2
            ? [1, 1]
            : words.length === 1
              ? [1]
              : [Math.ceil(words.length / 3), Math.ceil(words.length / 3), words.length - 2 * Math.ceil(words.length / 3)];

  // Visual hierarchy matching the Kathmandu reference:
  // word 0 ("hello"): white, medium-bold (0.86x)
  // word 1 ("and"): neon lime-yellow, big (1.16x)
  // word 2 ("welcome"): neon lime-yellow, big (1.18x)
  // word 3 ("to"): white, small (0.62x)
  // word 4 ("kalakar."): white, bold (0.98x)
  const sizePattern = [0.86, 1.16, 1.18, 0.62, 0.98];
  const highlightPattern = [false, true, true, false, false];

  const rows: KathmanduWordState[][] = [];
  let cursor = 0;

  for (let r = 0; r < rowSizes.length; r++) {
    const count = rowSizes[r];
    if (count <= 0) continue;
    const rowWords: KathmanduWordState[] = [];

    for (let c = 0; c < count && cursor < words.length; c++) {
      const idx = cursor++;
      const w = words[idx];
      const scheduledStart = Math.max(
        segment.start + idx * minStaggerSec,
        w.start
      );

      let opacity = 1;
      let translateY = 0;

      if (!isThumbnail) {
        const elapsed = currentTime - scheduledStart;
        if (elapsed <= 0) {
          opacity = 0;
          translateY = glideDistancePx;
        } else {
          const rawProgress = Math.min(1, elapsed / wordGlideSec);
          const eased = easeOutQuart(rawProgress);
          translateY = (1 - eased) * glideDistancePx;
          opacity = Math.min(1, rawProgress / 0.65);
        }
      }

      const isHighlight = highlightPattern[idx % highlightPattern.length];
      rowWords.push({
        text: style.uppercase ? w.text.toUpperCase() : w.text.toLowerCase(),
        row: r,
        sizeMultiplier: sizePattern[idx % sizePattern.length],
        isHighlight,
        color: isHighlight ? highlightColor : primaryColor,
        opacity,
        translateY,
      });
    }

    if (rowWords.length > 0) rows.push(rowWords);
  }

  return rows;
}
