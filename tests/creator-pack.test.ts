import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES, getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import {
  computeDynamicState,
  computeGoaState,
  computeLiquidGlassState,
  computeTwoTierGlowState,
} from "@/lib/templates/creatorPackRenderer";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Deleted Red Lockup templates & new 5-template creator pack", () => {
  const seg: CaptionSegment = {
    id: "cp1",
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

  it("removes Red Lockup and Editorial Red Lockup from BUILTIN_TEMPLATES", () => {
    expect(BUILTIN_TEMPLATES.some((t) => t.id === "red-lockup")).toBe(false);
    expect(BUILTIN_TEMPLATES.some((t) => t.id === "editorial-red-lockup")).toBe(false);
  });

  it("registers Goa with purple cursive accent and animated dotted swirl", () => {
    const tpl = getTemplateById("goa");
    expect(tpl.wordLayout).toBe("goa-swirl");
    const st = computeGoaState(seg, 0.8, tpl, templateToCaptionStyle(tpl));
    expect(st.words.some((w) => w.isAccent)).toBe(true);
    expect(st.swirlProgress).toBeGreaterThan(0);
  });

  it("registers Karachi and Devin Jatho 2.0 with two-tier glowing typography", () => {
    const karachi = getTemplateById("karachi");
    const dj = getTemplateById("devin-jatho-2");
    expect(karachi.wordLayout).toBe("karachi-glow");
    expect(dj.wordLayout).toBe("devin-jatho-duo");

    const kState = computeTwoTierGlowState(seg, 1.5, karachi, templateToCaptionStyle(karachi));
    expect(kState.topWords.map((w) => w.text)).toEqual(["HELLO", "AND"]);
    expect(kState.bottomWords.map((w) => w.text)).toEqual(["WELCOME", "TO", "KALAKAR."]);
  });

  it("registers Liquid Glass with smooth word-by-word illumination", () => {
    const tpl = getTemplateById("liquid-glass");
    expect(tpl.wordLayout).toBe("liquid-glass-pill");
    const st = computeLiquidGlassState(seg, 1.4, tpl, templateToCaptionStyle(tpl));
    expect(st.words[0].brightness).toBe(1);
    expect(st.words[st.words.length - 1].brightness).toBeLessThan(0.5);
  });

  it("registers Dynamic with 3-tier italic serif + bold yellow hero", () => {
    const tpl = getTemplateById("dynamic");
    expect(tpl.wordLayout).toBe("dynamic-editorial");
    const st = computeDynamicState(seg, 2.0, tpl, templateToCaptionStyle(tpl));
    expect(st.topItalic?.text).toBe("Hello");
    expect(st.midLead?.text).toBe("and");
    expect(st.midHero.text).toBe("WELCOME");
    expect(st.botLead?.text).toBe("to");
    expect(st.botItalic?.text).toBe("Kalakar.");
  });
});
