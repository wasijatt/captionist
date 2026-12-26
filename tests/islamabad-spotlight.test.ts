import { describe, expect, it } from "vitest";
import { getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeIslamabadState, computeSpotlightRows } from "@/lib/templates/creatorPackRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Islamabad and Spotlight Punch templates", () => {
  it("registers Islamabad with slanted uppercase rows, hand-drawn red circle, and script tail", () => {
    const tpl = getTemplateById("islamabad");
    expect(tpl.name).toBe("Islamabad");
    expect(tpl.wordLayout).toBe("islamabad-circle");
    expect(tpl.colors.highlight).toBe("#E11D48");
    expect(tpl.exportsViaCanvas).toBe(true);

    const seg: CaptionSegment = {
      id: "isb1",
      start: 0,
      end: 3.5,
      text: "Hello and welcome to Kalakar lets make great",
    };
    const st = computeIslamabadState(seg, 1.0, tpl, templateToCaptionStyle(tpl));
    expect(st.upperRows[0].text).toBe("HELLO AND");
    expect(st.circleProgress).toBeGreaterThan(0);
    expect(st.scriptTail?.text).toBe("lets make great");
  });

  it("registers Spotlight Punch and enlarges the biggest meaningful word per row", () => {
    const tpl = getTemplateById("spotlight-punch");
    expect(tpl.name).toBe("Spotlight Punch");
    expect(tpl.wordLayout).toBe("spotlight-punch");
    expect(tpl.exportsViaCanvas).toBe(true);

    const seg: CaptionSegment = {
      id: "sp1",
      start: 0,
      end: 4.0,
      text: "pandrah sau pachaas rupaye mein itne saare product miss karna banta",
    };
    const rows = computeSpotlightRows(seg, 1.5, tpl, templateToCaptionStyle(tpl));
    expect(rows.length).toBe(2);
    expect(rows[0].some((w) => w.isHero)).toBe(true);
    expect(rows[1].some((w) => w.isHero)).toBe(true);
  });
});
