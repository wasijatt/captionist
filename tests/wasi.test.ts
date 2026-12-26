import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeWasiState } from "@/lib/templates/wasiRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Wasi editorial 3-tier template", () => {
  it("registers Wasi with exact white + neon lime palette and canvas export", () => {
    const tpl = getTemplateById("wasi");
    expect(tpl.id).toBe("wasi");
    expect(tpl.name).toBe("Wasi");
    expect(tpl.wordLayout).toBe("wasi-editorial");
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(tpl.colors.highlight).toBe("#C8FF00");
    expect(tpl.exportsViaCanvas).toBe(true);
  });

  it("picks the biggest meaningful word as uppercase lime hero and aligns kicker/tail around it", () => {
    const tpl = getTemplateById("wasi");
    const style = templateToCaptionStyle(tpl);
    const seg: CaptionSegment = {
      id: "w1",
      start: 0,
      end: 3.5,
      text: "Hello and welcome to Kalakar.",
      words: [
        { text: "Hello", start: 0.0, end: 0.6 },
        { text: "and", start: 0.6, end: 1.0 },
        { text: "welcome", start: 1.0, end: 1.8 },
        { text: "to", start: 1.8, end: 2.2 },
        { text: "Kalakar.", start: 2.2, end: 3.5 },
      ],
    };

    const thumb = computeWasiState(seg, 0, tpl, style, { isThumbnail: true });
    expect(thumb.kicker?.text).toBe("Hello and");
    expect(thumb.hero.text).toBe("WELCOME");
    expect(thumb.tail?.text).toBe("to Kalakar.");

    // Kicker glides from left, tail glides from right, settling smoothly
    const early = computeWasiState(seg, 0.1, tpl, style);
    expect(early.kicker!.translateX).toBeLessThan(0);

    const settled = computeWasiState(seg, 3.4, tpl, style);
    expect(settled.kicker!.opacity).toBe(1);
    expect(settled.kicker!.translateX).toBeCloseTo(0, 2);
    expect(settled.tail!.opacity).toBe(1);
    expect(settled.tail!.translateX).toBeCloseTo(0, 2);
  });
});
