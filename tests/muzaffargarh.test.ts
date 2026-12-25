import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeMuzaffargarhState } from "@/lib/templates/muzaffargarhRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("MUZAFFARGARH template (neon Bebas Neue + white Kaushan Script brush duo)", () => {
  it("registers MUZAFFARGARH with exact duo fonts, neon yellow glow, and canvas export", () => {
    const tpl = getTemplateById("muzaffargarh");
    expect(tpl.id).toBe("muzaffargarh");
    expect(tpl.name).toBe("MUZAFFARGARH");
    expect(tpl.wordLayout).toBe("muzaffargarh-duo");
    expect(tpl.colors.highlight).toBe("#E9F83B");
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(tpl.exportsViaCanvas).toBe(true);
  });

  it("splits lines into uppercase yellow top words and white brush bottom words with smooth entrance", () => {
    const tpl = getTemplateById("muzaffargarh");
    const style = templateToCaptionStyle(tpl);
    const seg: CaptionSegment = {
      id: "m1",
      start: 0,
      end: 4.0,
      text: "Hello and Welcome to Kalakar.",
    };

    const startState = computeMuzaffargarhState(seg, 0.0, tpl, style);
    expect(startState.topWords.map((w) => w.text)).toEqual(["HELLO", "AND"]);
    expect(startState.bottomWords.map((w) => w.text)).toEqual(["Welcome", "to", "Kalakar."]);

    const midState = computeMuzaffargarhState(seg, 0.4, tpl, style);
    expect(midState.topWords[0].opacity).toBeGreaterThan(0);
    expect(midState.bottomWords[0].translateY).toBeGreaterThan(0);

    const endState = computeMuzaffargarhState(seg, 3.8, tpl, style);
    for (const w of [...endState.topWords, ...endState.bottomWords]) {
      expect(w.opacity).toBe(1);
      expect(w.translateY).toBeCloseTo(0, 2);
      expect(w.rotateDeg).toBeCloseTo(0, 2);
    }
  });
});
