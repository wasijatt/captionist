import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeKathmanduRows } from "@/lib/templates/kathmanduRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Kathmandu template (stacked neon cluster + slow smooth bottom-to-top word animation)", () => {
  it("registers Kathmandu with exact neon lime-yellow glow palette and slow slide-up config", () => {
    const tpl = getTemplateById("kathmandu");
    expect(tpl.id).toBe("kathmandu");
    expect(tpl.name).toBe("Kathmandu");
    expect(tpl.wordLayout).toBe("kathmandu-stack");
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(tpl.colors.highlight).toBe("#E9F83B");
    expect(tpl.animation.type).toBe("slide-up");
    expect(tpl.exportsViaCanvas).toBe(true);
  });

  it("arranges 5 words into [2, 2, 1] cluster and glides words one-by-one from down to up smoothly", () => {
    const tpl = getTemplateById("kathmandu");
    const style = templateToCaptionStyle(tpl);
    const seg: CaptionSegment = {
      id: "k1",
      start: 0,
      end: 4.0,
      text: "Hello and welcome to captionist.",
    };

    const t0 = computeKathmanduRows(seg, 0.0, tpl, style);
    expect(t0.map((r) => r.length)).toEqual([2, 2, 1]);
    expect(t0[0][0].text).toBe("hello");
    expect(t0[0][1].text).toBe("and");
    expect(t0[1][0].text).toBe("welcome");
    expect(t0[1][1].text).toBe("to");
    expect(t0[2][0].text).toBe("captionist.");

    // Exact alternating colors matching the reference screenshot
    expect(t0[0][0].color).toBe("#FFFFFF");
    expect(t0[0][1].color).toBe("#E9F83B");
    expect(t0[1][0].color).toBe("#E9F83B");
    expect(t0[1][1].color).toBe("#FFFFFF");
    expect(t0[2][0].color).toBe("#FFFFFF");

    // At t=0.25s, word 1 has started gliding upward from down, while word 5 is still waiting below
    const tEarly = computeKathmanduRows(seg, 0.25, tpl, style);
    expect(tEarly[0][0].opacity).toBeGreaterThan(0);
    expect(tEarly[0][0].translateY).toBeGreaterThan(0);
    expect(tEarly[2][0].opacity).toBe(0);

    // At t=4.5s (after the intentionally slow 0.65x glide finishes), every word is settled
    const tSettled = computeKathmanduRows(seg, 4.5, tpl, style);
    for (const row of tSettled) {
      for (const word of row) {
        expect(word.opacity).toBe(1);
        expect(word.translateY).toBeCloseTo(0, 3);
      }
    }
  });
});
