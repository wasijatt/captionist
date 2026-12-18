import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES } from "../lib/templates/registry";
import { templateToCaptionStyle } from "../lib/templates/schema";
import { computeScatteredCaptionLayout } from "../lib/templates/scatterRenderer";

const template = BUILTIN_TEMPLATES.find((item) => item.id === "bottom-scatter")!;

describe("Bottom Scatter caption layout", () => {
  it("keeps stable random word placements in the bottom band across both axes", () => {
    const segment = {
      id: "scatter-1",
      start: 0,
      end: 4,
      text: "keep the center clear while words glide",
    };
    const style = templateToCaptionStyle(template);
    const first = computeScatteredCaptionLayout(segment, 2, template, style, 1080, 1920);
    const second = computeScatteredCaptionLayout(segment, 2, template, style, 1080, 1920);

    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
    expect(Math.max(...first.map((word) => word.x)) -
      Math.min(...first.map((word) => word.x))).toBeGreaterThan(30);
    expect(Math.max(...first.map((word) => word.y)) -
      Math.min(...first.map((word) => word.y))).toBeGreaterThan(10);
    for (const word of first) {
      expect(word.x).toBeGreaterThanOrEqual(7);
      expect(word.x).toBeLessThanOrEqual(93);
      expect(word.y).toBeGreaterThanOrEqual(60);
      expect(word.y).toBeLessThanOrEqual(92);
      expect(word.fontSize).toBeGreaterThan(0);
    }
  });

  it("supports a narrower width and clearly varied but readable word sizes", () => {
    const segment = {
      id: "scatter-2",
      start: 0,
      end: 5,
      text: "calm words feel soft",
    };
    const style = {
      ...templateToCaptionStyle(template),
      scatterHorizontalSpread: 60,
      scatterSizeVariation: 18,
    };
    const words = computeScatteredCaptionLayout(segment, 3, template, style, 1080, 1920);

    expect(words.length).toBeGreaterThan(1);
    expect(words.every((word) => word.x >= 20 && word.x <= 80)).toBe(true);
    const sizeDifference = Math.max(...words.map((word) => word.fontSize)) -
      Math.min(...words.map((word) => word.fontSize));
    expect(sizeDifference).toBeGreaterThan(0);
    expect(sizeDifference).toBeLessThan(style.fontSize * 1920 / 1080 * 0.4);
    expect(template.fontWeight).toBe(800);
  });

  it("eases words in instead of popping them at full size and opacity", () => {
    const segment = {
      id: "scatter-3",
      start: 0,
      end: 3,
      text: "smooth motion",
      words: [
        { text: "smooth", start: 0, end: 1.2 },
        { text: "motion", start: 1.2, end: 3 },
      ],
    };
    const style = templateToCaptionStyle(template);
    const early = computeScatteredCaptionLayout(segment, 0.01, template, style, 1080, 1920)[0];
    const settled = computeScatteredCaptionLayout(segment, 0.5, template, style, 1080, 1920)[0];

    expect(early).toBeDefined();
    expect(settled.opacity).toBeGreaterThan(early.opacity);
    expect(Math.abs(settled.translateX)).toBeLessThan(Math.abs(early.translateX));
    expect(settled.scale).toBeGreaterThan(early.scale);
  });
});
