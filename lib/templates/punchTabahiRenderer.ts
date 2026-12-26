import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

export interface StylizedWordState {
  text: string;
  opacity: number;
  scale: number;
  translateX: number;
  translateY: number;
  rotateDeg: number;
  isCurrent: boolean;
  fillColor: string;
  strokeColor: string;
  glowStrength: number;
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBackSoft(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Black Punch: heavy black condensed text with crisp white outline.
 * Smooth weighty slam-in from scale 1.32 -> 1.0, plus glowing outline pulse on the active word.
 */
export function computeBlackPunchWords(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): StylizedWordState[] {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!words.length) return [];

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const intensity = Math.max(0.3, style.animationIntensity || template.animation.intensity || 1.15);

  const fillColor = style.color || template.colors.text || "#0A0A0A";
  const strokeColor = template.colors.outline || "#FFFFFF";
  const slamDurSec = 0.44 / speed;
  const staggerSec = 0.1 / speed;

  return words.map((w, idx) => {
    const text = style.uppercase ? w.text.toUpperCase() : w.text;
    if (isThumbnail) {
      return {
        text,
        opacity: 1,
        scale: 1,
        translateX: 0,
        translateY: 0,
        rotateDeg: 0,
        isCurrent: false,
        fillColor,
        strokeColor,
        glowStrength: 0.45,
      };
    }

    const isCurrent = currentTime >= w.start && currentTime <= w.end;
    const enterStart = Math.max(segment.start + idx * staggerSec, segment.start);
    const elapsed = currentTime - enterStart;

    let opacity = 1;
    let scale = 1;
    let translateY = 0;
    let glowStrength = 0.4;

    if (elapsed <= 0) {
      opacity = 0;
      scale = 1.28;
      translateY = -10 * intensity;
    } else if (elapsed < slamDurSec) {
      const p = elapsed / slamDurSec;
      const eased = easeOutCubic(p);
      opacity = Math.min(1, p / 0.5);
      scale = 1.28 - eased * 0.28;
      translateY = (1 - eased) * -10 * intensity;
      glowStrength = 0.4 + (1 - eased) * 0.6;
    }

    if (isCurrent && opacity > 0.2) {
      const dur = Math.max(0.12, w.end - w.start);
      const wp = Math.max(0, Math.min(1, (currentTime - w.start) / dur));
      const pulse = Math.sin(wp * Math.PI);
      scale *= 1 + pulse * 0.09 * Math.min(1.5, intensity);
      translateY -= pulse * 4 * Math.min(1.5, intensity);
      glowStrength = Math.max(glowStrength, 0.55 + pulse * 0.45);
    }

    return {
      text,
      opacity,
      scale,
      translateX: 0,
      translateY,
      rotateDeg: 0,
      isCurrent,
      fillColor,
      strokeColor,
      glowStrength,
    };
  });
}

/**
 * Tabahi: bold slanted comic uppercase (Bangers) in crisp white with thick black outline.
 * Smooth diagonal glide-snap entrance + energetic active-word pop & micro-tilt.
 */
export function computeTabahiWords(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): StylizedWordState[] {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!words.length) return [];

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const intensity = Math.max(0.3, style.animationIntensity || template.animation.intensity || 1.2);

  const primaryColor = style.color || template.colors.text || "#FFFFFF";
  const highlightColor = style.activeWordColor || template.colors.highlight || primaryColor;
  const strokeColor = template.colors.outline || "#000000";

  const enterDurSec = 0.46 / speed;
  const staggerSec = 0.1 / speed;

  return words.map((w, idx) => {
    const text = style.uppercase ? w.text.toUpperCase() : w.text;
    if (isThumbnail) {
      return {
        text,
        opacity: 1,
        scale: 1,
        translateX: 0,
        translateY: 0,
        rotateDeg: 0,
        isCurrent: false,
        fillColor: primaryColor,
        strokeColor,
        glowStrength: 0,
      };
    }

    const isCurrent = currentTime >= w.start && currentTime <= w.end;
    const enterStart = Math.max(segment.start + idx * staggerSec, segment.start);
    const elapsed = currentTime - enterStart;

    let opacity = 1;
    let scale = 1;
    let translateX = 0;
    let translateY = 0;
    let rotateDeg = 0;

    if (elapsed <= 0) {
      opacity = 0;
      scale = 0.72;
      translateX = -22 * intensity;
      translateY = 16 * intensity;
      rotateDeg = -4;
    } else if (elapsed < enterDurSec) {
      const p = elapsed / enterDurSec;
      const easedScale = easeOutBackSoft(p);
      const easedPos = easeOutCubic(p);
      opacity = Math.min(1, p / 0.48);
      scale = 0.72 + easedScale * 0.28;
      translateX = (1 - easedPos) * -22 * intensity;
      translateY = (1 - easedPos) * 16 * intensity;
      rotateDeg = (1 - easedPos) * -4;
    }

    if (isCurrent && opacity > 0.2) {
      const dur = Math.max(0.12, w.end - w.start);
      const wp = Math.max(0, Math.min(1, (currentTime - w.start) / dur));
      const pulse = Math.sin(wp * Math.PI);
      scale *= 1 + pulse * 0.13 * Math.min(1.5, intensity);
      translateY -= pulse * 6 * Math.min(1.5, intensity);
      rotateDeg += (idx % 2 === 0 ? -1 : 1) * pulse * 2.5 * Math.min(1.5, intensity);
    }

    return {
      text,
      opacity,
      scale,
      translateX,
      translateY,
      rotateDeg,
      isCurrent,
      fillColor: isCurrent ? highlightColor : primaryColor,
      strokeColor,
      glowStrength: isCurrent ? 0.3 : 0,
    };
  });
}
