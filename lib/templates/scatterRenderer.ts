import { alignCleanedWordsDP } from "@/lib/captions/align";
import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "./schema";

export interface ScatteredWordFrame {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  color: string;
  opacity: number;
  scale: number;
  translateX: number;
  translateY: number;
}

interface WordBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed: number, salt: number): number {
  let value = (seed + Math.imul(salt + 1, 0x9e3779b9)) >>> 0;
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function easeOutCubic(value: number): number {
  const remaining = 1 - clamp(value, 0, 1);
  return 1 - remaining * remaining * remaining;
}

function overlapArea(a: WordBounds, b: WordBounds): number {
  const overlapWidth = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const overlapHeight = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return overlapWidth * overlapHeight;
}

/**
 * Assign deterministic random positions inside a bottom band and avoid word collisions.
 * Seeded placement keeps words steady while the video is playing or being exported.
 */
export function computeScatteredCaptionLayout(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle,
  frameWidth: number,
  frameHeight: number
): ScatteredWordFrame[] {
  const words = alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);
  if (!words.length || frameWidth <= 0 || frameHeight <= 0) return [];

  const scaleFactor = frameHeight / 1080;
  const baseFontSize = Math.max(14, style.fontSize * scaleFactor);
  const variation =
    clamp(style.scatterSizeVariation ?? template.scatter?.sizeVariation ?? 18, 0, 25) / 100;
  const horizontalSpread = clamp(
    style.scatterHorizontalSpread ?? template.scatter?.horizontalSpread ?? 86,
    50,
    90
  );
  const verticalSpread = clamp(
    style.scatterVerticalSpread ?? template.scatter?.verticalSpread ?? 28,
    18,
    40
  );
  const horizontalMin = (100 - horizontalSpread) / 2;
  const horizontalMax = 100 - horizontalMin;
  const verticalMax = 92;
  const verticalMin = verticalMax - verticalSpread;
  const verticalInset = clamp((baseFontSize / frameHeight) * 55, 2, 8);
  const motionDistance =
    clamp(style.scatterMotionDistance ?? template.scatter?.motionDistance ?? 32, 0, 120) *
    scaleFactor;
  const durationMs =
    clamp(style.scatterMotionDurationMs ?? template.scatter?.motionDurationMs ?? 420, 180, 1000) /
    Math.max(0.25, style.animationSpeed || 1);
  const segmentSeed = stableHash(`${segment.id}:${segment.text}`);
  const occupiedBounds: WordBounds[] = [];

  return words.flatMap((word, index) => {
    const seed = stableHash(`${segmentSeed}:${word.text.toLowerCase()}:${index}`);
    const sizeFactor = 1 + (seededUnit(seed, 3) * 2 - 1) * variation;
    let fontSize = baseFontSize * sizeFactor;
    const zoneWidth = frameWidth * horizontalSpread / 100;
    const estimatedWidth = word.text.length * fontSize * 0.66;
    if (estimatedWidth > zoneWidth) fontSize *= zoneWidth / Math.max(1, estimatedWidth);

    const wordWidth = word.text.length * fontSize * 0.66;
    const wordHeight = fontSize * 1.15;
    const halfWidthPercent = (wordWidth / frameWidth) * 50;
    const halfHeightPercent = (wordHeight / frameHeight) * 50;
    const minX = horizontalMin + halfWidthPercent;
    const maxX = horizontalMax - halfWidthPercent;
    const minY = Math.max(verticalMin + halfHeightPercent + verticalInset * 0.2, 60);
    const maxY = verticalMax - halfHeightPercent - verticalInset * 0.2;
    const padX = frameWidth * 0.012;
    const padY = frameHeight * 0.008;
    let x = minX + seededUnit(seed, 1) * Math.max(0, maxX - minX);
    let y = minY + seededUnit(seed, 2) * Math.max(0, maxY - minY);
    let bestBounds: WordBounds = {
      left: (x / 100) * frameWidth - wordWidth / 2 - padX,
      right: (x / 100) * frameWidth + wordWidth / 2 + padX,
      top: (y / 100) * frameHeight - wordHeight / 2 - padY,
      bottom: (y / 100) * frameHeight + wordHeight / 2 + padY,
    };
    let lowestOverlap = Infinity;

    for (let attempt = 0; attempt < 32; attempt++) {
      const candidateX =
        minX + seededUnit(seed, attempt * 2 + 1) * Math.max(0, maxX - minX);
      const candidateY =
        minY + seededUnit(seed, attempt * 2 + 2) * Math.max(0, maxY - minY);
      const bounds = {
        left: (candidateX / 100) * frameWidth - wordWidth / 2 - padX,
        right: (candidateX / 100) * frameWidth + wordWidth / 2 + padX,
        top: (candidateY / 100) * frameHeight - wordHeight / 2 - padY,
        bottom: (candidateY / 100) * frameHeight + wordHeight / 2 + padY,
      };
      const overlap = occupiedBounds.reduce(
        (total, previous) => total + overlapArea(bounds, previous),
        0
      );
      if (overlap < lowestOverlap) {
        lowestOverlap = overlap;
        x = candidateX;
        y = candidateY;
        bestBounds = bounds;
      }
      if (overlap === 0) break;
    }
    occupiedBounds.push(bestBounds);

    const entersAt = style.animationEnabled
      ? word.start - (durationMs * 0.15) / 1000
      : word.start;
    if (currentTime < entersAt) return [];

    const entrance = style.animationEnabled
      ? easeOutCubic((currentTime - entersAt) / (durationMs / 1000))
      : 1;
    const fadeOut = style.animationEnabled
      ? clamp((segment.end - currentTime) / 0.18, 0, 1)
      : 1;
    const active = currentTime >= word.start && currentTime <= word.end;
    const text = style.uppercase ? word.text.toUpperCase() : word.text;

    return [{
      text,
      x,
      y,
      fontSize,
      color: active && style.activeWordHighlight ? style.activeWordColor : style.color,
      opacity: entrance * fadeOut,
      scale: 0.94 + entrance * 0.06,
      translateX: (x < 50 ? -1 : 1) * motionDistance * (1 - entrance),
      translateY: (seededUnit(seed, 5) - 0.5) * motionDistance * 0.3 * (1 - entrance),
    }];
  });
}
