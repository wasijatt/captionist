import type { CaptionSegment, CaptionStyle } from "@/lib/captions/types";
import { type CaptionTemplate, templateToCaptionStyle } from "./schema";

export type DetectedScript = "latin" | "urdu" | "devanagari";

export function detectSegmentScript(text: string): DetectedScript {
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text)) {
    return "urdu";
  }
  if (/[\u0900-\u097F]/.test(text)) {
    return "devanagari";
  }
  return "latin";
}

export function isTemplateCompatibleWithScript(
  template: CaptionTemplate,
  script: DetectedScript
): boolean {
  if (!template.supportedScripts || template.supportedScripts.length === 0) {
    // If lockup/Red Lockup has no explicit supportedScripts, check kind/rtl
    if (template.kind === "lockup" && script !== "latin") {
      return false;
    }
    return true;
  }
  if (script === "latin") {
    return (
      template.supportedScripts.includes("latin") ||
      template.supportedScripts.includes("english")
    );
  }
  return template.supportedScripts.includes(script);
}

export function findCompatibleFallbackTemplate(
  script: DetectedScript,
  allTemplates: CaptionTemplate[],
  preferredFallback?: CaptionTemplate
): CaptionTemplate {
  if (preferredFallback && isTemplateCompatibleWithScript(preferredFallback, script)) {
    return preferredFallback;
  }
  if (script === "urdu") {
    const urduTpl = allTemplates.find(
      (t) => (t.urduFriendly || t.rtl) && isTemplateCompatibleWithScript(t, "urdu")
    );
    if (urduTpl) return urduTpl;
  }
  return (
    allTemplates.find((t) => isTemplateCompatibleWithScript(t, script)) ??
    allTemplates[0]
  );
}

export interface ResolvedSegmentTemplate {
  template: CaptionTemplate;
  style: CaptionStyle;
  isCustom: boolean;
  incompatible: boolean;
  detectedScript: DetectedScript;
  requestedTemplate?: CaptionTemplate;
}

export function resolveEffectiveSegmentTemplate(
  segment: CaptionSegment,
  projectTemplate: CaptionTemplate,
  projectStyle: CaptionStyle,
  allTemplates: CaptionTemplate[]
): ResolvedSegmentTemplate {
  const detectedScript = detectSegmentScript(segment.text);
  const requestedId = segment.templateId ?? null;
  const requestedTemplate = requestedId
    ? allTemplates.find((t) => t.id === requestedId) ?? projectTemplate
    : projectTemplate;

  const isCompatible = isTemplateCompatibleWithScript(requestedTemplate, detectedScript);

  const effectiveTemplate = isCompatible
    ? requestedTemplate
    : findCompatibleFallbackTemplate(detectedScript, allTemplates, projectTemplate);

  const baseStyle =
    effectiveTemplate.id === projectTemplate.id
      ? projectStyle
      : templateToCaptionStyle(effectiveTemplate);

  const mergedStyle: CaptionStyle = segment.styleOverrides
    ? { ...baseStyle, ...segment.styleOverrides }
    : baseStyle;

  return {
    template: effectiveTemplate,
    style: mergedStyle,
    isCustom: Boolean(requestedId && requestedId !== projectTemplate.id),
    incompatible: !isCompatible,
    detectedScript,
    requestedTemplate: !isCompatible ? requestedTemplate : undefined,
  };
}

/**
 * Transition rule: when two neighbouring lines use different templates (or touch),
 * the old one ends and the new one starts with no overlap and no flash.
 */
export function getActiveSegmentForTime(
  segments: CaptionSegment[],
  currentTime: number
): CaptionSegment | undefined {
  const active = segments.filter(
    (s) => s.text.trim().length > 0 && currentTime >= s.start && currentTime <= s.end
  );
  if (active.length === 0) return undefined;
  if (active.length === 1) return active[0];
  // If two lines touch at the exact boundary or overlap, the later-starting line wins cleanly.
  return [...active].sort((a, b) => (a.start !== b.start ? b.start - a.start : b.end - a.end))[0];
}

export function anySegmentExportsViaCanvas(
  segments: CaptionSegment[],
  projectTemplate: CaptionTemplate,
  projectStyle: CaptionStyle,
  allTemplates: CaptionTemplate[]
): boolean {
  if (projectTemplate.exportsViaCanvas || projectTemplate.animation.fallback === "canvas") {
    return true;
  }
  for (const seg of segments) {
    const resolved = resolveEffectiveSegmentTemplate(
      seg,
      projectTemplate,
      projectStyle,
      allTemplates
    );
    if (
      resolved.template.exportsViaCanvas ||
      resolved.template.animation.fallback === "canvas"
    ) {
      return true;
    }
  }
  return false;
}
