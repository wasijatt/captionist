export const TEXT_SIZE_PRESETS = [
  { id: "small", label: "Small", percent: 75 },
  { id: "normal", label: "Normal", percent: 100 },
  { id: "large", label: "Large", percent: 135 },
] as const;

export const DEFAULT_TEXT_SIZE_PERCENT = 100;

/**
 * Default base text height relative to the video frame:
 * - ~3.2% of frame height for tall/portrait videos (9:16 and 4:5, aspect < 0.9)
 * - ~4.0% of frame height for square/landscape videos (1:1 and 16:9, aspect >= 0.9)
 */
export function computeDefaultBaseFontPx(
  frameWidth: number,
  frameHeight: number
): number {
  const safeW = Math.max(1, frameWidth);
  const safeH = Math.max(1, frameHeight);
  const aspect = safeW / safeH;
  const ratio = aspect < 0.9 ? 0.032 : 0.04;
  return safeH * ratio;
}

export interface ResponsiveFontOptions {
  frameWidth: number;
  frameHeight: number;
  textSizePercent?: number;
  /** Optional relative scale from a template's design (1.0 = standard base size) */
  templateScale?: number;
  text?: string;
  maxWidthRatio?: number;
  measureWidth?: (fontPx: number, text: string) => number;
}

/**
 * Compute the rendered pixel font size for a frame, applying shrink-to-fit
 * so a typical 5-word line never exceeds 80% of the frame width.
 */
export function computeResponsiveFontSize(options: ResponsiveFontOptions): number {
  const {
    frameWidth,
    frameHeight,
    textSizePercent = DEFAULT_TEXT_SIZE_PERCENT,
    templateScale = 1,
    text,
    maxWidthRatio = 0.8,
    measureWidth,
  } = options;

  const clampedPct = Math.max(50, Math.min(200, textSizePercent));
  const basePx = computeDefaultBaseFontPx(frameWidth, frameHeight);
  let fontPx = basePx * templateScale * (clampedPct / 100);

  if (text && text.trim().length > 0) {
    const maxAllowedWidth = Math.max(40, frameWidth * maxWidthRatio);
    const estimateWidth = (px: number, sample: string) =>
      measureWidth ? measureWidth(px, sample) : sample.length * px * 0.56;

    // Measure the longest line (splitting on explicit newlines if any)
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    let widest = 0;
    for (const line of lines) {
      widest = Math.max(widest, estimateWidth(fontPx, line));
    }

    if (widest > maxAllowedWidth && widest > 0) {
      fontPx = fontPx * (maxAllowedWidth / widest);
    }
  }

  return Math.max(12, Math.round(fontPx));
}
