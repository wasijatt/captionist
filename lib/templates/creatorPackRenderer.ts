import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutQuart(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 4);
}

export interface WordAnimState {
  text: string;
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  isAccent: boolean;
  color: string;
}

/* ---------- 1. GOA: Bold white + purple script accent word + dotted swirl ---------- */
export interface GoaState {
  words: WordAnimState[];
  accentColor: string;
  swirlProgress: number; // 0..1 drawn left-to-right
}

export function computeGoaState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): GoaState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const accentColor = style.activeWordColor || template.colors.highlight || "#C084FC";
  if (!timed.length) return { words: [], accentColor, swirlProgress: 0 };

  // Pick a short connector/middle word for the purple cursive pop (like "to" in "Welcome to Kalakar.")
  const accentIdx = timed.length >= 3 ? 1 : timed.length === 2 ? 0 : -1;
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const dur = 0.5 / speed;
  const stagger = 0.1 / speed;

  const words: WordAnimState[] = timed.map((w, idx) => {
    const isAccent = idx === accentIdx;
    if (isThumbnail) {
      return {
        text: w.text,
        opacity: 1,
        translateX: 0,
        translateY: 0,
        scale: 1,
        isAccent,
        color: isAccent ? accentColor : textColor,
      };
    }
    const elapsed = currentTime - (segment.start + idx * stagger);
    const p = Math.max(0, Math.min(1, elapsed / dur));
    const e = easeOutCubic(p);
    return {
      text: w.text,
      opacity: elapsed <= 0 ? 0 : Math.min(1, p / 0.6),
      translateX: 0,
      translateY: (1 - e) * 16,
      scale: isAccent ? 0.86 + e * 0.18 : 0.94 + e * 0.06,
      isAccent,
      color: isAccent ? accentColor : textColor,
    };
  });

  const swirlProgress = isThumbnail
    ? 1
    : easeOutCubic(Math.max(0, Math.min(1, (currentTime - (segment.start + 0.18 / speed)) / (0.9 / speed))));

  return { words, accentColor, swirlProgress };
}

/* ---------- 2. KARACHI: Small white top + glowing red serif bottom ---------- */
export interface TwoTierGlowState {
  topWords: WordAnimState[];
  bottomWords: WordAnimState[];
  topColor: string;
  bottomColor: string;
  glowPulse: number;
}

export function computeTwoTierGlowState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): TwoTierGlowState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const topColor = style.color || template.colors.text || "#FFFFFF";
  const bottomColor = style.activeWordColor || template.colors.highlight || "#FF1E2D";
  if (!timed.length) return { topWords: [], bottomWords: [], topColor, bottomColor, glowPulse: 1 };

  const topCount = timed.length <= 1 ? 1 : timed.length === 2 ? 1 : 2;
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.8);
  const glowPulse = isThumbnail
    ? 1
    : 0.82 + 0.18 * Math.sin(Math.max(0, currentTime - segment.start) * 3.0 * speed);

  const build = (list: typeof timed, delayBase: number, fromY: number, color: string): WordAnimState[] =>
    list.map((w, idx) => {
      if (isThumbnail) {
        return { text: w.text.toUpperCase(), opacity: 1, translateX: 0, translateY: 0, scale: 1, isAccent: false, color };
      }
      const elapsed = currentTime - (segment.start + delayBase + idx * (0.09 / speed));
      const p = Math.max(0, Math.min(1, elapsed / (0.58 / speed)));
      const e = easeOutQuart(p);
      return {
        text: w.text.toUpperCase(),
        opacity: elapsed <= 0 ? 0 : Math.min(1, p / 0.6),
        translateX: 0,
        translateY: (1 - e) * fromY,
        scale: 0.92 + e * 0.08,
        isAccent: false,
        color,
      };
    });

  return {
    topWords: build(timed.slice(0, topCount), 0, -14, topColor),
    bottomWords: build(timed.slice(topCount), 0.16 / speed, 20, bottomColor),
    topColor,
    bottomColor,
    glowPulse,
  };
}

/* ---------- 3. LIQUID GLASS: Frosted pill + smooth word-by-word illumination ---------- */
export interface LiquidGlassState {
  words: Array<{ text: string; brightness: number; isActive: boolean }>;
  pillOpacity: number;
  pillScale: number;
  textColor: string;
}

export function computeLiquidGlassState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): LiquidGlassState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.9);

  if (isThumbnail) {
    return {
      words: timed.map((w, i) => ({
        text: w.text,
        brightness: i < Math.ceil(timed.length * 0.65) ? 1 : 0.28,
        isActive: i < Math.ceil(timed.length * 0.65),
      })),
      pillOpacity: 1,
      pillScale: 1,
      textColor,
    };
  }

  const pe = currentTime - segment.start;
  const pp = Math.max(0, Math.min(1, pe / (0.45 / speed)));
  const peased = easeOutCubic(pp);

  return {
    pillOpacity: pe <= 0 ? 0 : Math.min(1, pp / 0.55),
    pillScale: 0.94 + peased * 0.06,
    textColor,
    words: timed.map((w) => {
      if (currentTime >= w.end) return { text: w.text, brightness: 1, isActive: true };
      if (currentTime < w.start) return { text: w.text, brightness: 0.28, isActive: false };
      const wp = Math.max(0, Math.min(1, (currentTime - w.start) / Math.max(0.08, w.end - w.start)));
      return {
        text: w.text,
        brightness: 0.28 + easeOutCubic(wp) * 0.72,
        isActive: true,
      };
    }),
  };
}

/* ---------- 4. DYNAMIC: Editorial 3-tier italic serif + huge gold hero ---------- */
export interface DynamicEditorialState {
  topItalic: WordAnimState | null;
  midLead: WordAnimState | null;
  midHero: WordAnimState;
  botLead: WordAnimState | null;
  botItalic: WordAnimState | null;
  textColor: string;
  heroColor: string;
}

export function computeDynamicState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): DynamicEditorialState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const w = timed.map((x) => x.text);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const heroColor = style.activeWordColor || template.colors.highlight || "#EAB308";
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);

  const make = (text: string, delay: number, dy: number, color: string, isAccent = false): WordAnimState => {
    if (isThumbnail) {
      return { text, opacity: 1, translateX: 0, translateY: 0, scale: 1, isAccent, color };
    }
    const e = currentTime - (segment.start + delay / speed);
    const p = Math.max(0, Math.min(1, e / (0.55 / speed)));
    const eased = easeOutQuart(p);
    return {
      text,
      opacity: e <= 0 ? 0 : Math.min(1, p / 0.6),
      translateX: 0,
      translateY: (1 - eased) * dy,
      scale: isAccent ? 0.88 + eased * 0.12 : 0.94 + eased * 0.06,
      isAccent,
      color,
    };
  };

  if (w.length === 0) {
    return { topItalic: null, midLead: null, midHero: make("", 0, 0, heroColor, true), botLead: null, botItalic: null, textColor, heroColor };
  }
  if (w.length === 1) {
    return { topItalic: null, midLead: null, midHero: make(w[0].toUpperCase(), 0, 14, heroColor, true), botLead: null, botItalic: null, textColor, heroColor };
  }
  if (w.length === 2) {
    return {
      topItalic: make(w[0], 0, -12, textColor),
      midLead: null,
      midHero: make(w[1].toUpperCase(), 0.12, 16, heroColor, true),
      botLead: null,
      botItalic: null,
      textColor,
      heroColor,
    };
  }
  if (w.length === 3) {
    return {
      topItalic: make(w[0], 0, -12, textColor),
      midLead: null,
      midHero: make(w[1].toUpperCase(), 0.12, 16, heroColor, true),
      botLead: null,
      botItalic: make(w[2], 0.24, 14, textColor),
      textColor,
      heroColor,
    };
  }

  // 4-5+ words -> exact "Hello" / "and WELCOME" / "to Kalakar." structure
  return {
    topItalic: make(w[0], 0, -12, textColor),
    midLead: make(w[1], 0.1, 10, textColor),
    midHero: make(w[2].toUpperCase(), 0.16, 16, heroColor, true),
    botLead: w.length >= 5 ? make(w[3], 0.26, 12, textColor) : null,
    botItalic: make(w.slice(w.length >= 5 ? 4 : 3).join(" "), 0.32, 14, textColor),
    textColor,
    heroColor,
  };
}

/* ---------- 5. EDITORIAL LOCKUP: Nestled kicker + huge red Libre Bodoni hero + right-aligned tail ---------- */
export interface EditorialLockupState {
  kicker: WordAnimState | null;
  hero: WordAnimState;
  tail: WordAnimState | null;
  textColor: string;
  heroColor: string;
  glowPulse: number;
}

const EDITORIAL_STOP = new Set([
  "a", "an", "the", "is", "are", "was", "were", "in", "on", "of", "to", "for",
  "at", "by", "or", "and", "ka", "ki", "ke", "ko", "se", "ne", "me", "mein",
  "main", "ye", "wo", "hai", "hain", "ho", "tha", "thi", "bhi", "hi", "ya",
]);

export function computeEditorialLockupState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): EditorialLockupState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const w = timed.map((x) => x.text);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const heroColor = style.activeWordColor || template.colors.highlight || "#E10002";

  if (!w.length) {
    return {
      kicker: null,
      hero: { text: "", opacity: 0, translateX: 0, translateY: 0, scale: 1, isAccent: true, color: heroColor },
      tail: null,
      textColor,
      heroColor,
      glowPulse: 0,
    };
  }

  let heroIdx = 1;
  if (w.length === 1) {
    heroIdx = 0;
  } else if (w.length === 2) {
    heroIdx = 1;
  } else {
    let bestScore = -1;
    for (let i = 0; i < w.length; i++) {
      const clean = w[i].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
      const isStop = EDITORIAL_STOP.has(clean.toLowerCase());
      const middleBonus = i > 0 && i < w.length - 1 ? 0.6 : 0;
      const score = (isStop ? clean.length * 0.25 : clean.length) + middleBonus;
      if (score > bestScore) {
        bestScore = score;
        heroIdx = i;
      }
    }
  }

  const kickerText = heroIdx > 0 ? w.slice(0, heroIdx).join(" ") : "";
  const heroText = w[heroIdx];
  const tailText = heroIdx < w.length - 1 ? w.slice(heroIdx + 1).join(" ") : "";

  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const glowPulse = isThumbnail
    ? 0.85
    : 0.7 + 0.3 * Math.sin(Math.max(0, currentTime - segment.start) * 2.8 * speed);

  const mk = (text: string, delay: number, dx: number, dy: number, color: string, isAccent = false): WordAnimState => {
    if (isThumbnail) {
      return { text, opacity: 1, translateX: 0, translateY: 0, scale: 1, isAccent, color };
    }
    const e = currentTime - (segment.start + delay / speed);
    const p = Math.max(0, Math.min(1, e / (0.58 / speed)));
    const eased = easeOutQuart(p);
    return {
      text,
      opacity: e <= 0 ? 0 : Math.min(1, p / 0.55),
      translateX: (1 - eased) * dx,
      translateY: (1 - eased) * dy,
      scale: isAccent ? 0.92 + eased * 0.08 : 0.96 + eased * 0.04,
      isAccent,
      color,
    };
  };

  return {
    kicker: kickerText ? mk(kickerText, 0.04, -10, -8, textColor) : null,
    hero: mk(heroText, 0.14, 0, 22, heroColor, true),
    tail: tailText ? mk(tailText, 0.3, 12, 10, textColor) : null,
    textColor,
    heroColor,
    glowPulse,
  };
}

/* ---------- 6. ISLAMABAD: Slanted white stacked uppercase + hand-drawn red circle + script tail ---------- */
export interface IslamabadState {
  upperRows: WordAnimState[];
  scriptTail: WordAnimState | null;
  circleProgress: number; // 0..1 stroke draw progress
  textColor: string;
  circleColor: string;
}

export function computeIslamabadState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): IslamabadState {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  const words = timed.map((w) => w.text);
  const textColor = style.color || template.colors.text || "#FFFFFF";
  const circleColor = style.activeWordColor || template.colors.highlight || "#E11D48";
  if (!words.length) return { upperRows: [], scriptTail: null, circleProgress: 0, textColor, circleColor };

  // Split: upper condensed slanted rows (2 words, 2 words, 1 word) + optional script tail
  const rowTexts: string[] = [];
  let scriptText = "";
  if (words.length <= 2) {
    rowTexts.push(words.join(" ").toUpperCase());
  } else if (words.length <= 4) {
    rowTexts.push(words.slice(0, 2).join(" ").toUpperCase());
    rowTexts.push(words.slice(2).join(" ").toUpperCase());
  } else if (words.length <= 6) {
    rowTexts.push(words.slice(0, 2).join(" ").toUpperCase());
    rowTexts.push(words.slice(2, 4).join(" ").toUpperCase());
    scriptText = words.slice(4).join(" ");
  } else {
    rowTexts.push(words.slice(0, 2).join(" ").toUpperCase());
    rowTexts.push(words.slice(2, 4).join(" ").toUpperCase());
    rowTexts.push(words[4].toUpperCase());
    scriptText = words.slice(5).join(" ");
  }

  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.85);
  const upperRows: WordAnimState[] = rowTexts.map((txt, idx) => {
    if (isThumbnail) {
      return { text: txt, opacity: 1, translateX: 0, translateY: 0, scale: 1, isAccent: idx === 0, color: textColor };
    }
    const e = currentTime - (segment.start + (idx * 0.14) / speed);
    const p = Math.max(0, Math.min(1, e / (0.5 / speed)));
    const eased = easeOutQuart(p);
    return {
      text: txt,
      opacity: e <= 0 ? 0 : Math.min(1, p / 0.55),
      translateX: (1 - eased) * -20,
      translateY: (1 - eased) * 6,
      scale: 0.94 + eased * 0.06,
      isAccent: idx === 0,
      color: textColor,
    };
  });

  let scriptTail: WordAnimState | null = null;
  if (scriptText) {
    if (isThumbnail) {
      scriptTail = { text: scriptText, opacity: 1, translateX: 0, translateY: 0, scale: 1, isAccent: false, color: textColor };
    } else {
      const se = currentTime - (segment.start + (rowTexts.length * 0.14 + 0.08) / speed);
      const sp = Math.max(0, Math.min(1, se / (0.52 / speed)));
      const seased = easeOutCubic(sp);
      scriptTail = {
        text: scriptText,
        opacity: se <= 0 ? 0 : Math.min(1, sp / 0.6),
        translateX: 0,
        translateY: (1 - seased) * 12,
        scale: 1,
        isAccent: false,
        color: textColor,
      };
    }
  }

  const circleProgress = isThumbnail
    ? 1
    : easeOutCubic(Math.max(0, Math.min(1, (currentTime - (segment.start + 0.2 / speed)) / (0.7 / speed))));

  return { upperRows, scriptTail, circleProgress, textColor, circleColor };
}

/* ---------- 7. SPOTLIGHT PUNCH: Clean inline uppercase white with one huge hero word per row ---------- */
export interface SpotlightWordState extends WordAnimState {
  isHero: boolean;
}

export function computeSpotlightRows(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  isThumbnail = false
): SpotlightWordState[][] {
  const timed = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!timed.length) return [];

  const textColor = style.color || template.colors.text || "#FFFFFF";
  const heroColor = style.activeWordColor || template.colors.highlight || textColor;
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 0.9);

  // Split into 1 or 2 balanced horizontal rows
  const splitAt = timed.length <= 4 ? timed.length : Math.ceil(timed.length / 2);
  const rawRows = [timed.slice(0, splitAt), timed.slice(splitAt)].filter((r) => r.length > 0);

  let globalIdx = 0;
  // Deterministic per-segment hash so both lines pick a varied prominent word without frame jitter
  let hash = 0;
  for (let i = 0; i < segment.id.length; i++) {
    hash = (hash * 31 + segment.id.charCodeAt(i)) >>> 0;
  }

  return rawRows.map((row, rowIdx) => {
    // Pick a varied large hero word on BOTH lines (preferring meaningful words >= 3 chars)
    let heroLocalIdx = (hash + rowIdx * 7) % row.length;
    const candidates = row
      .map((w, idx) => {
        const clean = w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
        return { idx, len: clean.length, isStop: EDITORIAL_STOP.has(clean.toLowerCase()) };
      })
      .filter((c) => !c.isStop && c.len >= 3);
    if (candidates.length > 0) {
      heroLocalIdx = candidates[(hash + rowIdx * 3) % candidates.length].idx;
    }

    return row.map((w, localIdx) => {
      const idx = globalIdx++;
      const isHero = localIdx === heroLocalIdx;
      const text = w.text.toUpperCase();
      if (isThumbnail) {
        return {
          text,
          opacity: 1,
          translateX: 0,
          translateY: 0,
          scale: 1,
          isAccent: isHero,
          isHero,
          color: isHero ? heroColor : textColor,
        };
      }
      const enterStart = Math.max(segment.start + idx * (0.06 / speed), segment.start);
      const elapsed = currentTime - enterStart;
      const p = Math.max(0, Math.min(1, elapsed / (0.42 / speed)));
      const eased = easeOutQuart(p);
      const isCurrent = currentTime >= w.start && currentTime <= w.end;
      const pulse = isCurrent
        ? Math.sin(Math.max(0, Math.min(1, (currentTime - w.start) / Math.max(0.12, w.end - w.start))) * Math.PI)
        : 0;
      return {
        text,
        opacity: elapsed <= 0 ? 0 : Math.min(1, p / 0.55),
        translateX: 0,
        translateY: (1 - eased) * (isHero ? 14 : 9) - pulse * (isHero ? 5 : 2),
        scale: (isHero ? 0.84 + eased * 0.16 : 0.94 + eased * 0.06) * (1 + pulse * (isHero ? 0.08 : 0.03)),
        isAccent: isHero,
        isHero,
        color: isHero ? heroColor : textColor,
      };
    });
  });
}
