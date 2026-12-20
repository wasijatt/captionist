import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { alignCleanedWordsDP, buildLinesFromWords, markAutoEmphasis } from "../lib/captions/align";
import { BUILTIN_TEMPLATES } from "../lib/templates/registry";
import { captionTemplateSchema, templateToCaptionStyle } from "../lib/templates/schema";
import { computePreviewFrameState, renderTemplateToAss } from "../lib/templates/renderer";
import { computeWer } from "../scripts/eval/wer";
import {
  cloneLottieWithCaption,
  distributeCaptionWords,
  splitViralCaption,
} from "../lib/templates/lottieText";
import { computeViralCaptionLayout } from "../lib/templates/viralCaptionRenderer";

describe("Part 1: Roman Urdu first-class support & WER", () => {
  it("normalizes Roman Urdu spelling variants before computing WER", () => {
    const ref = fs.readFileSync(
      path.join(process.cwd(), "tests", "samples", "roman-urdu", "reference.srt"),
      "utf8"
    );
    const hyp = fs.readFileSync(
      path.join(process.cwd(), "tests", "samples", "roman-urdu", "hypothesis.srt"),
      "utf8"
    );
    const normalized = computeWer(ref, hyp, true);
    const raw = computeWer(ref, hyp, false);
    expect(normalized.wer).toBe(0);
    expect(raw.wer).toBeGreaterThan(0);
  });

  it("includes 20+ few-shot examples in prompts/roman-urdu.md", () => {
    const content = fs.readFileSync(path.join(process.cwd(), "prompts", "roman-urdu.md"), "utf8");
    const examples = content.match(/^\d+\.\s+Input:/gm) ?? [];
    expect(examples.length).toBeGreaterThanOrEqual(20);
  });
});

describe("Part 2: Dynamic-programming word alignment & lines", () => {
  it("maps cleaned words back to original timestamps and handles insertions/deletions", () => {
    const orig = [
      { text: "मेरी", start: 0.2, end: 0.6 },
      { text: "वेब", start: 0.6, end: 1.0 },
      { text: "बनचुकी", start: 1.0, end: 1.6 },
      { text: "है", start: 1.6, end: 2.0 },
    ];
    const aligned = alignCleanedWordsDP("meri web ban chuki hai", orig, 0.2, 2.0);
    expect(aligned.length).toBe(5);
    expect(aligned[0].start).toBeGreaterThanOrEqual(0.2);
    expect(aligned[4].end).toBeLessThanOrEqual(2.0);
    for (let i = 1; i < aligned.length; i++) {
      expect(aligned[i].start).toBeGreaterThanOrEqual(aligned[i - 1].start);
    }

    const lines = buildLinesFromWords(markAutoEmphasis(aligned), 3);
    expect(lines.length).toBe(2);
    expect(lines[0].words.length).toBe(3);
  });
});

describe("Part 3: Template JSON validation & ASS/Preview rendering", () => {
  it("distributes long Extraordinary captions across original layers without dropping words", () => {
    const words = "one two three four five six seven eight nine ten eleven twelve".split(" ");
    const groups = distributeCaptionWords(words, 5);
    expect(groups.join(" ").split(" ").filter(Boolean)).toEqual(words);
  });

  it("splits generated captions into the template lead, headline, and animated subtitle", () => {
    const result = splitViralCaption("Creat Content for viral reels");
    expect(result).toEqual({
      lead: "Creat",
      headline: "Content",
      subtitle: ["for", "viral", "reels"],
    });

    const longResult = splitViralCaption("one two three four five six seven eight");
    expect([longResult.lead, longResult.headline, ...longResult.subtitle].join(" ").split(" "))
      .toEqual("one two three four five six seven eight".split(" "));
  });

  it("renders every generated word in the dynamic preview layout", () => {
    const template = BUILTIN_TEMPLATES.find((item) => item.id === "red-lockup")!;
    const style = templateToCaptionStyle(template);
    const caption = "this generated caption keeps every word in the template";
    const layout = computeViralCaptionLayout(template.raw, caption, 2, style, template.fontSize, template.fontFamily);
    expect(layout.layers.map((layer) => layer.text).join(" ").split(/\s+/)).toEqual(caption.split(" "));
    expect(layout.layers.find((layer) => layer.role === "headline")?.color).toBe("#D90002");
    expect(layout.layers.every((layer) => layer.opacity === 1)).toBe(true);
  });

  it("preserves Extraordinary layer positions and maps customized text/color into Lottie layers", () => {
    const extraordinary = BUILTIN_TEMPLATES.find((template) => template.category === "Extraordinary");
    const style = extraordinary ? templateToCaptionStyle(extraordinary) : undefined;
    if (extraordinary && style) {
      style.color = "#123456";
      style.activeWordColor = "#ABCDEF";
      const cloned = cloneLottieWithCaption(
        extraordinary.raw,
        "one two three four five six",
        style,
        extraordinary.fontSize
      ) as unknown as {
        layers: Array<{
          ty: number;
          nm: string;
          t?: {
            d: {
              k: Array<{ s: { t: string; fc: number[] } }>;
            };
          };
        }>;
      };
      const textLayers = cloned.layers.filter((layer: { ty: number }) => layer.ty === 5);
      const logical = textLayers.find((layer: { nm: string }) => layer.nm === "Content ");
      expect(logical?.t?.d.k[0].s.t).toBe("two");
      expect(logical?.t?.d.k[0].s.fc).toEqual([171 / 255, 205 / 255, 239 / 255]);
      expect(textLayers.find((layer) => layer.nm === "Creat")?.t?.d.k[0].s.t).toBe("one");
    }
  });

  it("imports the Extraordinary Lottie template through the shared schema as canvas-only", () => {
    const extraordinary = BUILTIN_TEMPLATES.find((template) => template.category === "Extraordinary");
    expect(extraordinary).toBeDefined();
    expect(extraordinary?.exportsViaCanvas).toBe(true);
    expect(extraordinary?.raw).toBeDefined();
    expect(extraordinary?.raw).toMatchObject({ v: "5.12.2", fr: 60, w: 545, h: 959 });
  });

  it("registers the reference video as a dynamic Lottie template with its red headline accent", () => {
    const template = BUILTIN_TEMPLATES.find((item) => item.id === "red-lockup");
    expect(template).toBeDefined();
    expect(templateToCaptionStyle(template!).wordsPerCaption).toBe(5);
    expect(
      templateToCaptionStyle({
        ...template!,
        lockup: { ...template!.lockup, wordsPerCaption: 4 },
      }).wordsPerCaption
    ).toBe(4);
    const referenceJson = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "templates", "extraordinary", "source", "Caption_templete.json"), "utf8")
    );
    expect(template?.name).toBe("Red Lockup");
    expect(template?.fixedText).toBe(false);
    expect(template?.raw).toEqual(referenceJson);
    expect(template?.colors.text).toBe("#FFFFFF");
    expect(template?.colors.highlight).toBe("#D90002");
    expect(template?.raw).toMatchObject({
      w: 545,
      h: 959,
      fr: 60,
      layers: expect.arrayContaining([
        expect.objectContaining({ nm: "Content ", ty: 5 }),
      ]),
    });

    const customized = cloneLottieWithCaption(
      template?.raw,
      "this generated caption keeps every word in the template",
      templateToCaptionStyle(template!),
      template!.fontSize
    ) as typeof referenceJson;
    expect(customized.chars).toEqual([]);
    const visibleWords = customized.layers
      .filter((layer: { ty: number; nm: string }) => layer.ty === 5 && !/shadow|glow|blur/i.test(layer.nm))
      .map((layer: { t: { d: { k: Array<{ s: { t: string } }> } } }) => layer.t.d.k[0].s.t)
      .filter(Boolean)
      .join(" ");
    expect(visibleWords.split(/\s+/)).toEqual(
      "this generated caption keeps every word in the template".split(" ")
    );
  });
  it("validates >= 20 built-in templates and >= 6 Urdu/Roman friendly templates", () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(20);
    const urduFriendly = BUILTIN_TEMPLATES.filter((t) => t.urduFriendly);
    expect(urduFriendly.length).toBeGreaterThanOrEqual(6);

    for (const tpl of BUILTIN_TEMPLATES) {
      expect(() => captionTemplateSchema.parse(tpl)).not.toThrow();
    }
  });

  it("generates valid ASS with animation tags for every template animation type", () => {
    const sampleSeg = {
      id: "seg-1",
      start: 1.0,
      end: 3.5,
      text: "meri web kafi had tak ban chuki hai",
      words: [
        { text: "meri", start: 1.0, end: 1.3 },
        { text: "web", start: 1.3, end: 1.6 },
        { text: "kafi", start: 1.6, end: 2.0 },
        { text: "had", start: 2.0, end: 2.4 },
        { text: "tak", start: 2.4, end: 2.7 },
        { text: "ban", start: 2.7, end: 3.0 },
        { text: "chuki", start: 3.0, end: 3.3 },
        { text: "hai", start: 3.3, end: 3.5 },
      ],
    };

    for (const tpl of BUILTIN_TEMPLATES) {
      const style = templateToCaptionStyle(tpl);
      const ass = renderTemplateToAss([sampleSeg], tpl, style);
      expect(ass).toContain("[V4+ Styles]");
      expect(ass).toContain("Dialogue: 0,");

      if (tpl.animation.type === "karaoke-fill") expect(ass).toContain("\\kf");
      if (tpl.animation.type === "fade") expect(ass).toContain("\\fad(");
      if (tpl.animation.type === "slide-up") expect(ass).toContain("\\move(");
      if (tpl.animation.type === "pop-word") expect(ass).toContain("\\fscx");
      if (tpl.animation.type === "typewriter") expect(ass).toContain("\\alpha&HFF&");
      if (tpl.animation.type === "shake") expect(ass).toContain("\\frz");

      const preview = computePreviewFrameState(sampleSeg, 1.4, tpl, style);
      expect(preview.lines.length).toBeGreaterThan(0);
    }
  });

  it("renders Urdu Nastaliq RTL ASS without breaking letters or missing Noto Sans Arabic", () => {
    const urduTpl = BUILTIN_TEMPLATES.find((t) => t.id === "urdu-nastaliq-classic")!;
    const style = templateToCaptionStyle(urduTpl);
    const ass = renderTemplateToAss(
      [{ id: "u1", start: 0, end: 2, text: "میری ویب YouTube پر ہے" }],
      urduTpl,
      style
    );
    expect(ass).toContain("Style: Default,Noto Sans Arabic");
    expect(ass).toContain("{\\fnNoto Sans}YouTube{\\fnNoto Sans Arabic}");
  });
});
