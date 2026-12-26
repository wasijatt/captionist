import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeMrBeastWords } from "@/lib/templates/mrBeastRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Mr Beast Style 1 template (chunky outlined uppercase + smooth spring pop animation)", () => {
  it("registers Mr Beast Style 1 with Luckiest Guy font, thick black outline, and canvas export", () => {
    const tpl = getTemplateById("mr-beast-style-1");
    expect(tpl.id).toBe("mr-beast-style-1");
    expect(tpl.name).toBe("Mr Beast Style 1");
    expect(tpl.wordLayout).toBe("mr-beast-pop");
    expect(tpl.fontFamily).toBe("Luckiest Guy");
    expect(tpl.uppercase).toBe(true);
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(tpl.colors.outline).toBe("#000000");
    expect(tpl.outlineWidth).toBeGreaterThanOrEqual(4);
    expect(tpl.exportsViaCanvas).toBe(true);
  });

  it("uppercases text, staggers smooth pop-in entrance, and bounces the currently spoken word", () => {
    const tpl = getTemplateById("mr-beast-style-1");
    const style = templateToCaptionStyle(tpl);
    const seg: CaptionSegment = {
      id: "mb1",
      start: 0,
      end: 3.0,
      text: "Welcome to Kalakar.",
      words: [
        { text: "Welcome", start: 0.0, end: 1.0 },
        { text: "to", start: 1.0, end: 1.8 },
        { text: "Kalakar.", start: 1.8, end: 3.0 },
      ],
    };

    const thumb = computeMrBeastWords(seg, 0, tpl, style, { isThumbnail: true });
    expect(thumb.map((w) => w.text)).toEqual(["WELCOME", "TO", "KALAKAR."]);
    expect(thumb.every((w) => w.opacity === 1 && w.scale === 1)).toBe(true);

    // Mid-way through spoken word "TO" at t=1.4s: active word bounces above 1.0x scale
    const active = computeMrBeastWords(seg, 1.4, tpl, style);
    expect(active[1].isCurrent).toBe(true);
    expect(active[1].scale).toBeGreaterThan(1.02);
    expect(active[1].translateY).toBeLessThan(0);

    // Settled inactive word stays clean and readable
    expect(active[0].opacity).toBe(1);
    expect(active[0].scale).toBeCloseTo(1, 2);
  });
});
