import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES, getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { computeEditorialLockupLayout, computeViralCaptionLayout } from "@/lib/templates/viralCaptionRenderer";

describe("Editorial Red Lockup template (exact design, alignment, and 5-word count)", () => {
  it("registers editorial-red-lockup in Extraordinary category with exact 5-word count", () => {
    const tpl = getTemplateById("editorial-red-lockup");
    expect(tpl.id).toBe("editorial-red-lockup");
    expect(tpl.category).toBe("Extraordinary");
    expect(tpl.maxWordsPerLine).toBe(5);
    expect(tpl.lockup?.wordsPerCaption).toBe(5);
    expect(tpl.lockup?.layoutMode).toBe("editorial-nestled");
    expect(tpl.exportsViaCanvas).toBe(true);
    expect(tpl.colors.highlight).toBe("#D90002");
    expect(tpl.colors.text).toBe("#FFFFFF");
    expect(BUILTIN_TEMPLATES.some((t) => t.id === "editorial-red-lockup")).toBe(true);
  });

  it("maps 'Creat Content for viral reels' into 1 kicker, 1 red serif hero, and 3-word tail with exact nestled alignment", () => {
    const tpl = getTemplateById("editorial-red-lockup");
    const style = templateToCaptionStyle(tpl);

    const layout = computeViralCaptionLayout(
      tpl.raw,
      "Creat Content for viral reels",
      0,
      style,
      tpl.fontSize,
      tpl.fontFamily,
      { frameWidth: 545, frameHeight: 959, layoutMode: "editorial-nestled" }
    );

    const lead = layout.layers.find((l) => l.role === "lead")!;
    const hero = layout.layers.find((l) => l.role === "headline")!;
    const tails = layout.layers.filter((l) => l.role === "subtitle");

    expect(lead.text).toBe("Creat");
    expect(hero.text).toBe("Content");
    expect(tails.map((t) => t.text).join(" ")).toBe("for viral reels");

    // Exact colors and fonts
    expect(lead.color).toBe("#FFFFFF");
    expect(lead.fontFamily).toBe("Poppins");
    expect(lead.fontWeight).toBe(500);
    expect(hero.color).toBe("#D90002");
    expect(hero.fontFamily).toBe("Libre Bodoni");
    expect(hero.fontWeight).toBe(700);
    expect(tails[0].color).toBe("#FFFFFF");
    expect(tails[0].fontFamily).toBe("Poppins");
    expect(tails[0].fontWeight).toBe(400);

    // Kicker is nestled inside the notch right after the capital letter of the hero
    // (strictly inside hero.left..hero.right, NOT jammed to frame edge 4%)
    expect(lead.left).toBeGreaterThan(hero.left + (hero.right - hero.left) * 0.14);
    expect(lead.left).toBeLessThan(hero.left + (hero.right - hero.left) * 0.35);
    // Kicker baseline sits above hero baseline inside the capital letter height span
    expect(lead.y).toBeLessThan(hero.y);
    expect(lead.y).toBeGreaterThan(hero.top - hero.fontSize * 0.1);

    // Tail is right-aligned directly to the hero's right ink edge (NOT frame edge 96%)
    const firstTail = tails[0];
    expect(Math.abs(firstTail.right - hero.right)).toBeLessThan(hero.fontSize * 0.05);
    expect(firstTail.y).toBeGreaterThan(hero.y);
  });

  it("stays inside frame bounds across 9:16, 4:5, 1:1, and 16:9", () => {
    const tpl = getTemplateById("editorial-red-lockup");
    const style = templateToCaptionStyle(tpl);
    const frames: Array<[number, number]> = [
      [1080, 1920],
      [1080, 1350],
      [1080, 1080],
      [1920, 1080],
    ];

    for (const [w, h] of frames) {
      const layout = computeEditorialLockupLayout(
        "Creat Content for viral reels",
        0,
        style,
        tpl.fontSize,
        { frameWidth: w, frameHeight: h }
      );
      for (const layer of layout.layers) {
        expect(layer.left).toBeGreaterThanOrEqual(-0.5);
        expect(layer.right).toBeLessThanOrEqual(w + 0.5);
        expect(layer.top).toBeGreaterThanOrEqual(-0.5);
        expect(layer.bottom).toBeLessThanOrEqual(h + 0.5);
      }
    }
  });

  it("keeps consistent hero/kicker/tail font sizes across different lines and picks a big word as hero", () => {
    const tpl = getTemplateById("editorial-red-lockup");
    const style = templateToCaptionStyle(tpl);

    const line1 = computeEditorialLockupLayout("ye hai video edit", 0, style, tpl.fontSize, {
      frameWidth: 545,
      frameHeight: 959,
    });
    const line2 = computeEditorialLockupLayout("aaj hum content bana rahe", 0, style, tpl.fontSize, {
      frameWidth: 545,
      frameHeight: 959,
    });

    const h1 = line1.layers.find((l) => l.role === "headline")!;
    const h2 = line2.layers.find((l) => l.role === "headline")!;
    const k1 = line1.layers.find((l) => l.role === "lead")!;
    const k2 = line2.layers.find((l) => l.role === "lead")!;

    // Never picks short filler words ("hai", "hum") as the red hero
    expect(h1.text).toBe("video");
    expect(h2.text).toBe("content");

    // Uniform consistent font sizes across every line in the video
    expect(h1.fontSize).toBeCloseTo(h2.fontSize, 2);
    expect(k1.fontSize).toBeCloseTo(k2.fontSize, 2);
  });
});
