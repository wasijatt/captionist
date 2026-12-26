import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "in", "on", "of", "to", "for",
  "at", "by", "or", "and", "ka", "ki", "ke", "ko", "se", "ne", "me", "mein",
  "main", "ye", "wo", "hai", "hain", "ho", "tha", "thi", "bhi", "hi", "ya",
  "par", "pe", "ab", "aur",
]);

function pickWasiHeroIndex(words: string[]): number {
  if (words.length <= 1) return 0;
  if (words.length === 2) return 1;

  let bestIdx = 1;
  let bestScore = -1;
  for (let i = 0; i < words.length; i++) {
    const clean = words[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const lower = clean.toLowerCase();
    const isStop = STOP_WORDS.has(lower);
    const middleBonus = i > 0 && i < words.length - 1 ? 0.8 : 0;
    const score = (isStop ? clean.length * 0.2 : clean.length) + middleBonus;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

export interface WasiTierState {
  text: string;
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
}

export interface WasiLayoutState {
  kicker: WasiTierState | null;
  hero: WasiTierState;
  tail: WasiTierState | null;
  textColor: string;
  heroColor: string;
  glowStrength: number;
}

/**
 * Shared 3-tier editorial layout + smooth entrance evaluator for Wasi:
 * - Top-left aligned white kicker (words before hero)
 * - Huge uppercase neon-lime hero word (biggest meaningful word, consistent size across lines)
 * - Bottom-right aligned white tail (words after hero)
 */
export function computeWasiState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  options?: { isThumbnail?: boolean }
): WasiLayoutState {
  const timedWords = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const rawWords = timedWords.map((w) => w.text);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const heroColor = style.activeWordColor || template.colors.highlight || "#C8FF00";

  if (!rawWords.length) {
    return {
      kicker: null,
      hero: { text: "", opacity: 0, translateX: 0, translateY: 0, scale: 1 },
      tail: null,
      textColor,
      heroColor,
      glowStrength: 0,
    };
  }

  const heroIdx = pickWasiHeroIndex(rawWords);
  const kickerText = heroIdx > 0 ? rawWords.slice(0, heroIdx).join(" ") : "";
  const heroText = rawWords[heroIdx].toUpperCase();
  const tailText = heroIdx < rawWords.length - 1 ? rawWords.slice(heroIdx + 1).join(" ") : "";

  const isThumbnail = Boolean(options?.isThumbnail);
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const intensity = Math.max(0.3, style.animationIntensity || template.animation.intensity || 1.0);

  if (isThumbnail) {
    return {
      kicker: kickerText ? { text: kickerText, opacity: 1, translateX: 0, translateY: 0, scale: 1 } : null,
      hero: { text: heroText, opacity: 1, translateX: 0, translateY: 0, scale: 1 },
      tail: tailText ? { text: tailText, opacity: 1, translateX: 0, translateY: 0, scale: 1 } : null,
      textColor,
      heroColor,
      glowStrength: 0.45,
    };
  }

  const kickerDur = 0.5 / speed;
  const heroDur = 0.62 / speed;
  const tailDur = 0.52 / speed;

  // Kicker glides cleanly in from the left
  let kicker: WasiTierState | null = null;
  if (kickerText) {
    const e = currentTime - segment.start;
    const p = Math.max(0, Math.min(1, e / kickerDur));
    const eased = easeOutCubic(p);
    kicker = {
      text: kickerText,
      opacity: e <= 0 ? 0 : Math.min(1, p / 0.65),
      translateX: (1 - eased) * -16 * intensity,
      translateY: (1 - eased) * 4 * intensity,
      scale: 1,
    };
  }

  // Hero blooms smoothly upward with gentle scale + soft lime glow pulse while active
  const heroStart = segment.start + 0.14 / speed;
  const heroElapsed = currentTime - heroStart;
  const hp = Math.max(0, Math.min(1, heroElapsed / heroDur));
  const heased = easeOutQuart(hp);
  const heroWord = timedWords[heroIdx];
  const isHeroActive = Boolean(heroWord && currentTime >= heroWord.start && currentTime <= heroWord.end);
  const pulse = isHeroActive
    ? Math.sin(
        Math.max(0, Math.min(1, (currentTime - heroWord.start) / Math.max(0.12, heroWord.end - heroWord.start))) *
          Math.PI
      )
    : 0;

  const hero: WasiTierState = {
    text: heroText,
    opacity: heroElapsed <= 0 ? 0 : Math.min(1, hp / 0.6),
    translateX: 0,
    translateY: (1 - heased) * 14 * intensity,
    scale: (0.9 + heased * 0.1) * (1 + pulse * 0.045 * Math.min(1.4, intensity)),
  };

  // Tail glides cleanly in from the right, settling flush to hero's right edge
  let tail: WasiTierState | null = null;
  if (tailText) {
    const tailStart = segment.start + 0.28 / speed;
    const te = currentTime - tailStart;
    const tp = Math.max(0, Math.min(1, te / tailDur));
    const teasted = easeOutCubic(tp);
    tail = {
      text: tailText,
      opacity: te <= 0 ? 0 : Math.min(1, tp / 0.65),
      translateX: (1 - teasted) * 16 * intensity,
      translateY: (1 - teasted) * 4 * intensity,
      scale: 1,
    };
  }

  return {
    kicker,
    hero,
    tail,
    textColor,
    heroColor,
    glowStrength: 0.35 + pulse * 0.65,
  };
}
