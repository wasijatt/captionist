import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import {
  computeDefaultBaseFontPx,
  computeResponsiveFontSize,
} from "@/lib/templates/sizing";

const TEST_FRAMES = [
  { name: "9:16 (1080x1920)", width: 1080, height: 1920, expectedRatio: 0.032 },
  { name: "4:5 (1080x1350)", width: 1080, height: 1350, expectedRatio: 0.032 },
  { name: "1:1 (1080x1080)", width: 1080, height: 1080, expectedRatio: 0.04 },
  { name: "16:9 (1920x1080)", width: 1920, height: 1080, expectedRatio: 0.04 },
] as const;

describe("Part 3: Frame-relative normal-small default text size", () => {
  it("computes ~3.2% height for 9:16 & 4:5 and ~4% height for 1:1 & 16:9", () => {
    for (const frame of TEST_FRAMES) {
      const base = computeDefaultBaseFontPx(frame.width, frame.height);
      expect(base / frame.height).toBeCloseTo(frame.expectedRatio, 4);
    }
  });

  it("keeps a 5-word line within 80% of frame width and within expected height across every built-in template and aspect ratio", () => {
    const fiveWords = "Creat Content for viral reels";

    for (const frame of TEST_FRAMES) {
      const maxAllowedWidth = frame.width * 0.8;
      const expectedBasePx = frame.height * frame.expectedRatio;

      for (const tpl of BUILTIN_TEMPLATES) {
        const style = templateToCaptionStyle(tpl);
        expect(style.textSizePercent).toBe(100);

        let measuredWidth = 0;
        const fontPx = computeResponsiveFontSize({
          frameWidth: frame.width,
          frameHeight: frame.height,
          textSizePercent: style.textSizePercent,
          text: fiveWords,
          maxWidthRatio: 0.8,
          measureWidth: (px, text) => {
            measuredWidth = text.length * px * 0.56;
            return measuredWidth;
          },
        });

        const finalWidth = fiveWords.length * fontPx * 0.56;
        expect(fontPx).toBeGreaterThanOrEqual(12);
        expect(fontPx).toBeLessThanOrEqual(Math.round(expectedBasePx) + 2);
        expect(finalWidth).toBeLessThanOrEqual(maxAllowedWidth + 2);
      }
    }
  });

  it("shrinks long 5-word lines to fit within 80% of frame width", () => {
    const longLine = "Extraordinary Collaboration Transformational Entertainment Opportunity";
    const fontPx = computeResponsiveFontSize({
      frameWidth: 1080,
      frameHeight: 1920,
      textSizePercent: 100,
      text: longLine,
      maxWidthRatio: 0.8,
    });
    const estimatedWidth = longLine.length * fontPx * 0.56;
    expect(estimatedWidth).toBeLessThanOrEqual(1080 * 0.8 + 4);
  });
});
