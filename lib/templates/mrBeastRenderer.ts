import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

export interface MrBeastWordState {
  text: string;
  opacity: number;
  scale: number;
  translateY: number;
  rotateDeg: number;
  isCurrent: boolean;
  color: string;
}

function easeOutBackSoft(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Shared evaluator for Mr Beast Style 1:
 * - Chunky upright uppercase comic display text (Luckiest Guy) with thick black outline
 * - Smooth springy pop-in entrance per word (staggered) + gentle active-word bounce & tilt
 */
export function computeMrBeastWords(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): MrBeastWordState[] {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!words.length) return [];

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.9);
  const intensity = Math.max(0.3, style.animationIntensity || template.animation.intensity || 1.1);

  const primaryColor = style.color || template.colors.text || "#FFFFFF";
  const highlightColor = style.activeWordColor || template.colors.highlight || primaryColor;

  const popDurSec = 0.42 / speed;
  const staggerSec = 0.08 / speed;

  return words.map((w, idx) => {
    const text = style.uppercase ? w.text.toUpperCase() : w.text;

    if (isThumbnail) {
      return {
        text,
        opacity: 1,
        scale: 1,
        translateY: 0,
        rotateDeg: 0,
        isCurrent: false,
        color: primaryColor,
      };
    }

    const isCurrent = currentTime >= w.start && currentTime <= w.end;
    const enterStart = Math.max(segment.start + idx * staggerSec, segment.start);
    const enterElapsed = currentTime - enterStart;

    let opacity = 1;
    let scale = 1;
    let translateY = 0;
    let rotateDeg = 0;

    if (enterElapsed <= 0) {
      opacity = 0;
      scale = 0.65;
      translateY = 18 * intensity;
      rotateDeg = idx % 2 === 0 ? -3 : 3;
    } else if (enterElapsed < popDurSec) {
      const p = enterElapsed / popDurSec;
      const easedScale = easeOutBackSoft(p);
      const easedPos = easeOutCubic(p);
      opacity = Math.min(1, p / 0.45);
      scale = 0.65 + easedScale * 0.35;
      translateY = (1 - easedPos) * 18 * intensity;
      rotateDeg = (1 - easedPos) * (idx % 2 === 0 ? -3 : 3);
    }

    // Active word gets a smooth bouncy emphasis pulse while spoken
    if (isCurrent && opacity > 0.2) {
      const wordDur = Math.max(0.12, w.end - w.start);
      const wp = Math.max(0, Math.min(1, (currentTime - w.start) / wordDur));
      const pulse = Math.sin(wp * Math.PI);
      scale *= 1 + pulse * 0.13 * Math.min(1.5, intensity);
      translateY -= pulse * 6 * Math.min(1.5, intensity);
      rotateDeg += (idx % 2 === 0 ? -1 : 1) * pulse * 2.2 * Math.min(1.5, intensity);
    }

    return {
      text,
      opacity,
      scale,
      translateY,
      rotateDeg,
      isCurrent,
      color: isCurrent ? highlightColor : primaryColor,
    };
  });
}
