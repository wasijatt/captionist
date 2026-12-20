import { describe, expect, it } from "vitest";
import { DEFAULT_CAPTION_STYLE } from "../lib/captions/types";
import { resegmentByWordCount } from "../lib/captions/merge";
import { BUILTIN_TEMPLATES } from "../lib/templates/registry";
import { computePreviewFrameState } from "../lib/templates/renderer";
import { computeViralCaptionLayout } from "../lib/templates/viralCaptionRenderer";
import { captionTemplateSchema, redLockupSpecSchema, templateToCaptionStyle } from "../lib/templates/schema";
import fs from "node:fs";
import path from "node:path";

const RAW_LOCKUP = BUILTIN_TEMPLATES.find((t) => t.id === "red-lockup")?.raw ?? {
  w: 545,
  h: 959,
  fr: 60,
  layers: [],
};

const FRAME_SIZES: Array<[number, number]> = [
  [1080, 1920],
  [1920, 1080],
  [1080, 1080],
  [1080, 1350],
];

function rectsOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number }
): boolean {
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

describe("Part 2: Red Lockup template integration", () => {
  it("matches the fidelity values in the source Lottie and red-lockup template data", () => {
    const source = JSON.parse(fs.readFileSync(
      path.join(process.cwd(), "templates", "extraordinary", "source", "Caption_templete.json"),
      "utf8"
    ));
    const template = JSON.parse(fs.readFileSync(
      path.join(process.cwd(), "templates", "extraordinary", "red-lockup.json"),
      "utf8"
    ));

    expect(source.w).toBe(template.lockup.canvas.width);
    expect(source.h).toBe(template.lockup.canvas.height);
    expect(source.fr).toBe(template.lockup.canvas.fps);
    expect(template.lockup.tiers.kicker.fontSize).toBe(37);
    expect(template.lockup.tiers.hero.renderFontSize).toBe(132 * 0.84);
    expect(template.lockup.tiers.tail.fontSize).toBe(35);
    expect(template.lockup.animation.heroStartFrame).toBe(30);
    expect(template.lockup.animation.heroEndFrame).toBe(60);
    expect(template.lockup.animation.tailFrames).toEqual([58, 69, 81]);
    expect(template.lockup.animation.heroRiseDesign).toBe(30);
    expect(template.lockup.animation.easing).toEqual([0.333, 0, 0.171, 1]);
  });
  it("invariant: rendered tokens always equal tokens(caption.text) even when segment.words is stale", () => {
    const template = BUILTIN_TEMPLATES.find((t) => t.id === "bold-highlight") ?? BUILTIN_TEMPLATES[0];
    const seg = {
      id: "inv-1",
      start: 0,
      end: 3,
      text: "ziyada safar zaroor karo",
      // Stale Whisper words that should NEVER be rendered
      words: [
        { text: "jiyada", start: 0, end: 0.7 },
        { text: "saphar", start: 0.7, end: 1.4 },
        { text: "jaroor", start: 1.4, end: 2.1 },
        { text: "karo", start: 2.1, end: 3.0 },
      ],
    };

    const preview = computePreviewFrameState(seg, 1.0, template, {
      ...DEFAULT_CAPTION_STYLE,
      uppercase: false,
    });
    const renderedTokens = preview.lines.flatMap((line) => line.words.map((w) => w.text));
    expect(renderedTokens).toEqual(["ziyada", "safar", "zaroor", "karo"]);

    const lockup = computeViralCaptionLayout(
      RAW_LOCKUP,
      seg.text,
      1.6,
      DEFAULT_CAPTION_STYLE,
      37,
      "Poppins",
      { frameWidth: 1080, frameHeight: 1920 }
    );
    const lockupTokens = lockup.layers.flatMap((l) => l.text.split(/\s+/).filter(Boolean));
    expect(lockupTokens).toEqual(["ziyada", "safar", "zaroor", "karo"]);
  });

  it("enforces collision-free kicker/hero/tail bounding boxes and minimum sizes across 9:16, 16:9, 1:1, 4:5", () => {
    const sample = "Create pythonic content for viral reels";
    for (const [w, h] of FRAME_SIZES) {
      const layout = computeViralCaptionLayout(
        RAW_LOCKUP,
        sample,
        1.6,
        DEFAULT_CAPTION_STYLE,
        37,
        "Poppins",
        { frameWidth: w, frameHeight: h }
      );
      const lead = layout.layers.find((l) => l.role === "lead")!;
      const hero = layout.layers.find((l) => l.role === "headline")!;
      const tails = layout.layers.filter((l) => l.role === "subtitle");

      expect(lead).toBeDefined();
      expect(hero).toBeDefined();
      expect(tails.length).toBeGreaterThan(0);

      // Minimum size guarantees when unshrunk
      expect(lead.fontSize).toBeGreaterThanOrEqual(h * 0.034 * 0.99);
      for (const tail of tails) {
        expect(tail.fontSize).toBeGreaterThanOrEqual(h * 0.032 * 0.99);
      }

      // Zero glyph bbox intersections
      expect(rectsOverlap(lead, hero)).toBe(false);
      expect(lead.bottom).toBeLessThan(hero.top);
      for (const tail of tails) {
        expect(rectsOverlap(hero, tail)).toBe(false);
        expect(tail.top).toBeGreaterThan(hero.bottom);
      }
    }
  });

  it("left-aligns the kicker, centers the red headline, and right-aligns the tail", () => {
    const layout = computeViralCaptionLayout(
      RAW_LOCKUP,
      "Create pythonic content for viral reels",
      1.6,
      DEFAULT_CAPTION_STYLE,
      37,
      "Poppins",
      { frameWidth: 1080, frameHeight: 1920 }
    );

    const lead = layout.layers.find((l) => l.role === "lead")!;
    const headline = layout.layers.find((l) => l.role === "headline")!;
    const tail = layout.layers.find((l) => l.role === "subtitle")!;

    expect(lead.left).toBeCloseTo(layout.width * 0.04, 1);
    expect(headline.x).toBeCloseTo(layout.width / 2, 1);
    expect(tail.right).toBeCloseTo(layout.width * 0.96, 1);
  });

  it("supports separate kicker, headline, and tail alignment overrides", () => {
    const layout = computeViralCaptionLayout(
      RAW_LOCKUP,
      "Create pythonic content for viral reels",
      1.6,
      {
        ...DEFAULT_CAPTION_STYLE,
        kickerAlignment: "right",
        kickerX: 96,
        headlineAlignment: "left",
        headlineX: 4,
        tailAlignment: "center",
        tailX: 50,
      },
      37,
      "Poppins",
      { frameWidth: 1080, frameHeight: 1920 }
    );

    const lead = layout.layers.find((l) => l.role === "lead")!;
    const headline = layout.layers.find((l) => l.role === "headline")!;
    const tail = layout.layers.find((l) => l.role === "subtitle")!;

    expect(lead.right).toBeCloseTo(layout.width * 0.96, 1);
    expect(headline.left).toBeCloseTo(layout.width * 0.04, 1);
    expect(tail.x).toBeCloseTo(layout.width / 2, 1);
  });

  it("applies independent font, size, and color styling to each text tier", () => {
    const text = "Create pythonic content for viral reels";
    const base = computeViralCaptionLayout(
      RAW_LOCKUP,
      text,
      1.6,
      DEFAULT_CAPTION_STYLE,
      37,
      "Poppins",
      { frameWidth: 1080, frameHeight: 1920 }
    );
    const customized = computeViralCaptionLayout(
      RAW_LOCKUP,
      text,
      1.6,
      {
        ...DEFAULT_CAPTION_STYLE,
        kickerFontFamily: "Noto Sans",
        headlineFontFamily: "Bebas Neue",
        tailFontFamily: "Poppins",
        kickerSizeScale: 140,
        headlineSizeScale: 125,
        tailSizeScale: 70,
        kickerColor: "#22D3EE",
        headlineColor: "#FB7185",
        tailColor: "#4ADE80",
      },
      37,
      "Poppins",
      { frameWidth: 1080, frameHeight: 1920 }
    );

    const baseLead = base.layers.find((layer) => layer.role === "lead")!;
    const baseHeadline = base.layers.find((layer) => layer.role === "headline")!;
    const baseTail = base.layers.find((layer) => layer.role === "subtitle")!;
    const lead = customized.layers.find((layer) => layer.role === "lead")!;
    const headline = customized.layers.find((layer) => layer.role === "headline")!;
    const tail = customized.layers.find((layer) => layer.role === "subtitle")!;

    expect(lead.fontFamily).toBe("Noto Sans");
    expect(headline.fontFamily).toBe("Bebas Neue");
    expect(tail.fontFamily).toBe("Poppins");
    expect(lead.color).toBe("#22D3EE");
    expect(headline.color).toBe("#FB7185");
    expect(tail.color).toBe("#4ADE80");
    expect(lead.fontSize).toBeGreaterThan(baseLead.fontSize);
    expect(headline.fontSize).toBeGreaterThan(baseHeadline.fontSize);
    expect(tail.fontSize).toBeLessThan(baseTail.fontSize);
  });

  it("registers reel-ready templates with varied sizes and caption positions", () => {
    const reelTemplates = BUILTIN_TEMPLATES.filter((template) =>
      ["viral-punch", "hook-pop", "neon-pulse"].includes(template.id)
    );

    expect(reelTemplates).toHaveLength(3);
    expect(new Set(reelTemplates.map((template) => template.fontSize)).size).toBeGreaterThan(1);
    expect(new Set(reelTemplates.map((template) => template.position.y)).size).toBeGreaterThan(1);
  });

  it("round-trips saved lockup tier styling through the template schema", () => {
    const template = BUILTIN_TEMPLATES.find((item) => item.id === "red-lockup")!;
    const customized = {
      ...template,
      lockupTextStyles: {
        kicker: { color: "#22D3EE", sizeScale: 125, x: 12, alignment: "center" as const },
        headline: { fontFamily: "Bebas Neue", color: "#FB7185", sizeScale: 140 },
        tail: { fontFamily: "Noto Sans", color: "#4ADE80", sizeScale: 80, y: 62 },
      },
    };
    const restored = captionTemplateSchema.parse(JSON.parse(JSON.stringify(customized)));
    const style = templateToCaptionStyle(restored);

    expect(style.kickerColor).toBe("#22D3EE");
    expect(style.kickerSizeScale).toBe(125);
    expect(style.kickerX).toBe(12);
    expect(style.kickerAlignment).toBe("center");
    expect(style.headlineFontFamily).toBe("Bebas Neue");
    expect(style.headlineSizeScale).toBe(140);
    expect(style.tailFontFamily).toBe("Noto Sans");
    expect(style.tailColor).toBe("#4ADE80");
    expect(style.tailY).toBe(62);
  });

  it("protects against overflow on long words and 1, 2, 3, and 12-word captions", () => {
    const inputs = [
      "Istehsaalpasandaana",
      "Mutassirkunnandgan zindagi",
      "Intihaapasandi-aur-badtameezi zaroor khatam",
      "aaj kal log ziyada tar mobile par videos dekhte hain lekin safar jari hai",
    ];

    for (const [w, h] of FRAME_SIZES) {
      for (const text of inputs) {
        const layout = computeViralCaptionLayout(
          RAW_LOCKUP,
          text,
          1.6,
          DEFAULT_CAPTION_STYLE,
          37,
          "Poppins",
          { frameWidth: w, frameHeight: h }
        );
        expect(layout.layers.length).toBeGreaterThan(0);
        for (const layer of layout.layers) {
          expect(layer.left).toBeGreaterThanOrEqual(-0.5);
          expect(layer.right).toBeLessThanOrEqual(w + 0.5);
          expect(layer.top).toBeGreaterThanOrEqual(-0.5);
          expect(layer.bottom).toBeLessThanOrEqual(h + 0.5);
        }
      }
    }
  });

  it("resegments captions by words per caption (2-10) without calling AI", () => {
    const segs = [
      {
        id: "s1",
        start: 0,
        end: 6,
        text: "meri web kafi had tak ban chuki hai magar abhi kaam baqi hai",
      },
    ];
    const res = resegmentByWordCount(segs, 5);
    expect(res.length).toBe(3);
    for (const r of res) {
      expect(r.text.split(/\s+/).length).toBeLessThanOrEqual(5);
    }
    expect(res.map((r) => r.text).join(" ")).toBe(segs[0].text);
  });

  it("validates red-lockup.json with zod and matches every Lottie design number", () => {
    const template = JSON.parse(
      fs.readFileSync(
        path.join(process.cwd(), "templates", "extraordinary", "red-lockup.json"),
        "utf8"
      )
    );
    const parsedTpl = captionTemplateSchema.parse(template);
    const parsedLockup = redLockupSpecSchema.parse(template.lockup);

    expect(parsedTpl.category).toBe("Extraordinary");
    expect(parsedTpl.notes).toContain("Libre Bodoni Bold");
    expect(parsedLockup.canvas).toEqual({ width: 545, height: 959, fps: 60 });
    expect(parsedLockup.tiers!.kicker.color).toBe("#FFFFFF");
    expect(parsedLockup.tiers!.kicker.baselineDesign).toBe(585.5);
    expect(parsedLockup.tiers!.kicker.shadow).toEqual({
      color: "#000000",
      offsetX: 0.5,
      offsetY: 0.5,
      blur: 2,
    });
    expect(parsedLockup.tiers!.hero.color).toBe("#D90002");
    expect(parsedLockup.tiers!.hero.baselineDesign).toBe(645.5);
    expect(parsedLockup.tiers!.hero.shadow).toEqual({
      color: "#510606",
      offsetX: 1.5,
      offsetY: 1.5,
      blur: 5.5,
    });
    expect(parsedLockup.tiers!.hero.glow).toEqual({
      color: "#FF0000",
      blur: 8.1,
      opacity: 0.5,
    });
    expect(parsedLockup.tiers!.tail.color).toBe("#FFFFFF");
    expect(parsedLockup.tiers!.tail.baselineDesign).toBe(678);
    expect(parsedLockup.animation!.kickerFrame).toBe(20);
  });

  it("matches frame-by-frame element visibility and hero rise/color at frames 25, 36, 48, 60, 75, 90 on 544x958", () => {
    const sample = "Creat Content for viral reels";
    const redTpl = BUILTIN_TEMPLATES.find((t) => t.id === "red-lockup")!;
    const originalStyle = {
      ...templateToCaptionStyle(redTpl),
      animationEnabled: true,
      animationSpeed: 1,
    };

    const atFrame = (frame: number) =>
      computeViralCaptionLayout(
        RAW_LOCKUP,
        sample,
        frame / 60,
        originalStyle,
        37,
        "Poppins",
        { frameWidth: 544, frameHeight: 958 }
      );

    const f25 = atFrame(25);
    const f36 = atFrame(36);
    const f48 = atFrame(48);
    const f60 = atFrame(60);
    const f75 = atFrame(75);
    const f90 = atFrame(90);

    const lead25 = f25.layers.find((l) => l.role === "lead")!;
    const hero36 = f36.layers.find((l) => l.role === "headline")!;
    const hero48 = f48.layers.find((l) => l.role === "headline")!;
    const hero60 = f60.layers.find((l) => l.role === "headline")!;

    expect(lead25.opacity).toBeGreaterThan(0.9);
    // Hero rises into place from frame 30 -> 60 and stays #D90002 (R=217 within 215..245)
    expect(hero36.opacity).toBeGreaterThan(0);
    expect(hero48.opacity).toBeGreaterThanOrEqual(hero36.opacity);
    expect(hero60.opacity).toBe(1);
    expect(hero60.color).toBe("#D90002");
    const rChannel = parseInt(hero60.color.slice(1, 3), 16);
    expect(rChannel).toBeGreaterThanOrEqual(215);
    expect(rChannel).toBeLessThanOrEqual(245);

    // Tail words stay within frame bounds across frames 60, 75, 90
    const tail90 = f90.layers.filter((l) => l.role === "subtitle");
    expect(tail90.length).toBeGreaterThan(0);
    expect(f75.layers.filter((l) => l.role === "subtitle").length).toBeGreaterThan(0);
    for (const layer of f90.layers) {
      expect(layer.left).toBeGreaterThanOrEqual(0);
      expect(layer.right).toBeLessThanOrEqual(544);
    }
  });
});
