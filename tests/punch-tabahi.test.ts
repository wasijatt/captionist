import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeBlackPunchWords, computeTabahiWords } from "@/lib/templates/punchTabahiRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Black Punch and Tabahi templates", () => {
  const seg: CaptionSegment = {
    id: "pt1",
    start: 0,
    end: 3.0,
    text: "Welcome to Kalakar.",
    words: [
      { text: "Welcome", start: 0.0, end: 1.0 },
      { text: "to", start: 1.0, end: 1.8 },
      { text: "Kalakar.", start: 1.8, end: 3.0 },
    ],
  };

  it("registers Black Punch with black fill, white outline, and weighty slam animation", () => {
    const tpl = getTemplateById("black-punch");
    expect(tpl.name).toBe("Black Punch");
    expect(tpl.wordLayout).toBe("black-punch-slam");
    expect(tpl.colors.text).toBe("#0A0A0A");
    expect(tpl.colors.outline).toBe("#FFFFFF");
    expect(tpl.exportsViaCanvas).toBe(true);

    const style = templateToCaptionStyle(tpl);
    const early = computeBlackPunchWords(seg, 0.08, tpl, style);
    expect(early[0].scale).toBeGreaterThan(1.0);
    expect(early[0].opacity).toBeGreaterThan(0);

    const active = computeBlackPunchWords(seg, 1.4, tpl, style);
    expect(active[1].isCurrent).toBe(true);
    expect(active[1].glowStrength).toBeGreaterThan(0.55);
  });

  it("registers Tabahi with Bangers font, white fill, thick black outline, and diagonal glide animation", () => {
    const tpl = getTemplateById("tabahi");
    expect(tpl.name).toBe("Tabahi");
    expect(tpl.wordLayout).toBe("tabahi-slam");
    expect(tpl.fontFamily).toBe("Bangers");
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(tpl.colors.outline).toBe("#000000");
    expect(tpl.exportsViaCanvas).toBe(true);

    const style = templateToCaptionStyle(tpl);
    const thumb = computeTabahiWords(seg, 0, tpl, style, { isThumbnail: true });
    expect(thumb.map((w) => w.text)).toEqual(["WELCOME", "TO", "KALAKAR."]);

    const early = computeTabahiWords(seg, 0.1, tpl, style);
    expect(early[0].translateX).toBeLessThan(0);
    expect(early[0].translateY).toBeGreaterThan(0);

    const active = computeTabahiWords(seg, 1.4, tpl, style);
    expect(active[1].isCurrent).toBe(true);
    expect(active[1].scale).toBeGreaterThan(1.02);
  });
});
