import { describe, expect, it } from "vitest";
import { BUILTIN_TEMPLATES, getTemplateById } from "@/lib/templates/registry";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import {
  anySegmentExportsViaCanvas,
  getActiveSegmentForTime,
  resolveEffectiveSegmentTemplate,
} from "@/lib/templates/perLine";
import { renderTemplateToAss } from "@/lib/templates/renderer";
import { segmentCaptionLines } from "@/lib/captions/segmenter";
import type { CaptionSegment } from "@/lib/captions/types";

describe("Part 2: Per-line templates and mixed-template rendering", () => {
  const defaultTpl = getTemplateById("minimal-clean");
  const defaultStyle = templateToCaptionStyle(defaultTpl);
  const boldTpl = getTemplateById("bold-highlight");
  const redLockupTpl = getTemplateById("red-lockup");

  it("persists per-line templateId and styleOverrides on locked segments across re-segmentation", () => {
    const segs: CaptionSegment[] = [
      {
        id: "s1",
        start: 0,
        end: 2.0,
        text: "Creat Content for viral reels",
        templateId: redLockupTpl.id,
        styleOverrides: { color: "#FFFFFF" },
        locked: true,
      },
      {
        id: "s2",
        start: 2.1,
        end: 5.5,
        text: "aaj hum sab mil kar ye naya video bana rahe hain",
      },
    ];

    const resegmented = segmentCaptionLines(segs, { wordsPerLine: 4 });
    const first = resegmented.find((s) => s.id === "s1");
    expect(first).toBeDefined();
    expect(first?.templateId).toBe(redLockupTpl.id);
    expect(first?.styleOverrides?.color).toBe("#FFFFFF");
    expect(first?.locked).toBe(true);
  });

  it("warns and falls back when an Urdu-script line is assigned a Latin-only template", () => {
    const urduSeg: CaptionSegment = {
      id: "u1",
      start: 0,
      end: 2.0,
      text: "میری ویب کافی حد تک بن چکی ہے",
      templateId: redLockupTpl.id,
    };

    const resolved = resolveEffectiveSegmentTemplate(
      urduSeg,
      defaultTpl,
      defaultStyle,
      BUILTIN_TEMPLATES
    );
    expect(resolved.incompatible).toBe(true);
    expect(resolved.detectedScript).toBe("urdu");
    expect(resolved.template.id).not.toBe(redLockupTpl.id);
  });

  it("enforces clean transition ordering without overlap or flash between different templates", () => {
    const segs: CaptionSegment[] = [
      { id: "a", start: 0, end: 2.0, text: "First line", templateId: boldTpl.id },
      { id: "b", start: 2.0, end: 4.0, text: "Second line", templateId: redLockupTpl.id },
    ];

    expect(getActiveSegmentForTime(segs, 1.5)?.id).toBe("a");
    // At exact boundary 2.0, the new line wins cleanly without double-rendering
    expect(getActiveSegmentForTime(segs, 2.0)?.id).toBe("b");
  });

  it("emits multiple ASS styles and non-overlapping Dialogue lines for mixed templates", () => {
    const segs: CaptionSegment[] = [
      { id: "a", start: 0, end: 2.1, text: "First line", templateId: defaultTpl.id },
      { id: "b", start: 2.0, end: 4.0, text: "Second line", templateId: boldTpl.id },
    ];

    const ass = renderTemplateToAss(segs, defaultTpl, defaultStyle, BUILTIN_TEMPLATES);
    expect(ass).toContain("Style: Default,");
    expect(ass).toContain(`Style: Tpl_${boldTpl.id.replace(/[^a-zA-Z0-9_-]/g, "_")}_`);
    expect(ass).toContain(",Default,,0,0,0,,");
    expect(ass).toContain(`,Tpl_${boldTpl.id.replace(/[^a-zA-Z0-9_-]/g, "_")}_`);
    // Line "a" end clamped from 2.1 to 2.0 so it doesn't overlap line "b"
    expect(ass).toContain("0:00:00.00,0:00:02.00,Default");
  });

  it("detects canvas export requirement when any line uses a canvas-only template", () => {
    const segsNoCanvas: CaptionSegment[] = [
      { id: "a", start: 0, end: 2.0, text: "Normal line", templateId: boldTpl.id },
    ];
    expect(
      anySegmentExportsViaCanvas(segsNoCanvas, defaultTpl, defaultStyle, BUILTIN_TEMPLATES)
    ).toBe(false);

    const segsWithRedLockup: CaptionSegment[] = [
      ...segsNoCanvas,
      { id: "b", start: 2.1, end: 4.0, text: "Creat Content for viral reels", templateId: redLockupTpl.id },
    ];
    expect(
      anySegmentExportsViaCanvas(segsWithRedLockup, defaultTpl, defaultStyle, BUILTIN_TEMPLATES)
    ).toBe(true);
  });
});
