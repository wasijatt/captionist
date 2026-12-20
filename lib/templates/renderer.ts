import type { CaptionSegment, CaptionStyle, WordTiming } from "../captions/types";
import { alignCleanedWordsDP, buildLinesFromWords, markAutoEmphasis } from "../captions/align";
import { isHinglishMode, markEnglishWordsInHinglish } from "../captions/englishHighlight";
import { assTime, formatAssTextWithScriptFonts, toAssColor } from "../captions/formats";
import type { CaptionTemplate, TemplateAnimationType } from "./schema";
import { resolveEffectiveSegmentTemplate } from "./perLine";

export interface RenderedWordState {
  text: string;
  color: string;
  scale: number;
  opacity: number;
  translateY: number;
  translateX: number;
  pillBackground?: string;
  underlineProgress: number;
  isCurrent: boolean;
  isSpoken: boolean;
}

export interface RenderedLineState {
  words: RenderedWordState[];
}

export interface PreviewFrameState {
  segmentId: string;
  lines: RenderedLineState[];
  containerOpacity: number;
  containerTranslateY: number;
}

function getEffectiveWords(
  segment: CaptionSegment,
  style: CaptionStyle
): WordTiming[] {
  const tokens = segment.text.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];

  const wordsMatchText =
    segment.words &&
    segment.words.length === tokens.length &&
    segment.words.every((w, idx) => w.text === tokens[idx]);

  const baseWords = wordsMatchText
    ? segment.words!
    : alignCleanedWordsDP(segment.text, segment.words, segment.start, segment.end);

  const withEmphasis = style.autoEmphasis ? markAutoEmphasis(baseWords) : baseWords;
  return markEnglishWordsInHinglish(
    withEmphasis,
    isHinglishMode(segment.sourceLanguage, segment.outputScript)
  );
}

/**
 * Shared frame-state evaluator used by BOTH the 60fps HTML preview and Canvas fallback renderer.
 */
export function computePreviewFrameState(
  segment: CaptionSegment,
  currentTime: number,
  template: CaptionTemplate,
  style: CaptionStyle
): PreviewFrameState {
  const animType: TemplateAnimationType = style.animationEnabled
    ? template.animation.type
    : "none";
  const speed = Math.max(0.25, style.animationSpeed || template.animation.speed || 1);
  const intensity = Math.max(0.25, style.animationIntensity || template.animation.intensity || 1);

  const words = getEffectiveWords(segment, style);
  const maxPerLine = Math.max(1, style.maxWordsPerLine || template.maxWordsPerLine || 4);

  // For pop-word, display only the active word (or closest word) for punchy single-word kinetics.
  const activeIdx = words.findIndex((w) => currentTime >= w.start && currentTime <= w.end);
  const visibleWords =
    animType === "pop-word" && words.length > 0
      ? [words[activeIdx >= 0 ? activeIdx : Math.max(0, words.findIndex((w) => w.start > currentTime) - 1)]]
      : words;

  const lines = buildLinesFromWords(visibleWords, maxPerLine);
  const elapsed = Math.max(0, currentTime - segment.start);
  const remaining = Math.max(0, segment.end - currentTime);

  let containerOpacity = 1;
  let containerTranslateY = 0;
  const fadeWindow = 0.22 / speed;
  if (animType === "fade" || animType === "slide-up") {
    if (elapsed < fadeWindow) {
      const p = elapsed / fadeWindow;
      containerOpacity = p;
      if (animType === "slide-up") containerTranslateY = (1 - p) * 18 * intensity;
    } else if (remaining < fadeWindow) {
      containerOpacity = Math.max(0, remaining / fadeWindow);
    }
  }

  let globalWordIdx = 0;
  const renderedLines: RenderedLineState[] = lines.map((line) => ({
    words: line.words.map((w) => {
      const idx = globalWordIdx++;
      const isCurrent = currentTime >= w.start && currentTime <= w.end;
      const isSpoken = currentTime >= w.start;
      const wordDur = Math.max(0.08, w.end - w.start);
      const wordProgress = isCurrent
        ? Math.max(0, Math.min(1, (currentTime - w.start) / wordDur))
        : isSpoken
          ? 1
          : 0;

      const text = style.uppercase ? w.text.toUpperCase() : w.text;
      let color = style.color;
      let scale = 1;
      let opacity = 1;
      let translateY = 0;
      let translateX = 0;
      let pillBackground: string | undefined;
      let underlineProgress = 0;

      if (w.emphasized) {
        color = style.activeWordColor;
      }

      switch (animType) {
        case "word-highlight":
        case "gradient-pop": {
          if (isCurrent) {
            color = style.activeWordColor;
            scale = 1 + 0.08 * intensity;
          } else if (!isSpoken) {
            opacity = 0.6;
          }
          break;
        }
        case "pop-word": {
          const pop = Math.sin(Math.min(1, wordProgress * 1.4 * speed) * Math.PI);
          scale = 1 + 0.22 * intensity * pop;
          color = style.activeWordColor;
          break;
        }
        case "karaoke-fill": {
          if (isSpoken) {
            color = style.activeWordColor;
          } else {
            opacity = 0.55;
          }
          break;
        }
        case "box-highlight": {
          if (isCurrent) {
            pillBackground = style.activeWordColor;
            color = "#0F172A";
            scale = 1 + 0.05 * intensity;
          }
          break;
        }
        case "typewriter": {
          opacity = isSpoken ? 1 : 0;
          break;
        }
        case "bounce": {
          if (isCurrent) {
            color = style.activeWordColor;
            translateY = -Math.abs(Math.sin(wordProgress * Math.PI * speed)) * 10 * intensity;
            scale = 1 + 0.1 * intensity;
          }
          break;
        }
        case "shake": {
          if (isCurrent) {
            color = style.activeWordColor;
            translateX = Math.sin(wordProgress * Math.PI * 6 * speed) * 4 * intensity;
          }
          break;
        }
        case "underline-sweep": {
          if (isCurrent) {
            color = style.activeWordColor;
            underlineProgress = wordProgress;
          } else if (isSpoken) {
            underlineProgress = 1;
          }
          break;
        }
        case "dual-color": {
          color = idx % 2 === 0 ? style.color : style.activeWordColor;
          if (isCurrent) scale = 1 + 0.08 * intensity;
          break;
        }
        default:
          break;
      }

      return {
        text,
        color,
        scale,
        opacity,
        translateY,
        translateX,
        pillBackground,
        underlineProgress,
        isCurrent,
        isSpoken,
      };
    }),
  }));

  return {
    segmentId: segment.id,
    lines: renderedLines,
    containerOpacity,
    containerTranslateY,
  };
}

function opacityToAssAlphaHex(opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  return Math.round((1 - clamped) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
}

function getAssAlignment(alignment: CaptionStyle["alignment"], yPercent: number): number {
  const col = alignment === "left" ? 1 : alignment === "right" ? 3 : 2;
  if (yPercent > 66) return col;
  if (yPercent < 33) return col + 6;
  return col + 3;
}

function buildAssStyleLine(
  styleName: string,
  template: CaptionTemplate,
  style: CaptionStyle
): string {
  const fontFamily = style.fontFamily || template.fontFamily;
  const fontSize = Math.max(16, Math.round(style.fontSize));
  const boldFlag = style.bold ? -1 : 0;
  const italicFlag = style.italic ? -1 : 0;
  const primaryColour = toAssColor(style.color, "00");
  const bgAlpha = opacityToAssAlphaHex(style.backgroundOpacity);
  const bgColor = toAssColor(style.backgroundColor, bgAlpha);
  const outlineHex = toAssColor(template.colors.outline, "00");
  const borderStyle = style.background ? 3 : 1;
  const outlineColour = style.background ? bgColor : outlineHex;
  const backColour = style.background ? bgColor : toAssColor(template.colors.shadow, "80");
  const outlineWidth = style.background
    ? Math.max(6, style.outlineWidth + 6)
    : Math.max(0, style.outlineWidth);
  const shadowDepth = style.background ? 0 : Math.max(0, style.shadowDepth);
  const assAlign = getAssAlignment(style.alignment, style.positionY);
  return `Style: ${styleName},${fontFamily},${fontSize},${primaryColour},&H000000FF,${outlineColour},${backColour},${boldFlag},${italicFlag},0,0,100,100,${template.letterSpacing},0,${borderStyle},${outlineWidth},${shadowDepth},${assAlign},56,56,${style.marginV},1`;
}

/**
 * Render segments into ASS using each segment's resolved template (or project default),
 * emitting one ASS Style per template and clean non-overlapping transitions.
 */
export function renderTemplateToAss(
  segments: CaptionSegment[],
  template: CaptionTemplate,
  style: CaptionStyle,
  allTemplates: CaptionTemplate[] = [template]
): string {
  const ordered = [...segments]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));

  const styleLines: string[] = [buildAssStyleLine("Default", template, style)];
  const styleKeyToName = new Map<string, string>();
  const defaultStyleKey = JSON.stringify({
    tid: template.id,
    f: style.fontFamily,
    s: style.fontSize,
    c: style.color,
    b: style.bold,
    i: style.italic,
    bg: style.background,
    bgc: style.backgroundColor,
    bgo: style.backgroundOpacity,
    ow: style.outlineWidth,
    sd: style.shadowDepth,
    al: style.alignment,
    py: style.positionY,
    mv: style.marginV,
  });
  styleKeyToName.set(defaultStyleKey, "Default");

  const dialogues: string[] = [];

  for (let segIdx = 0; segIdx < ordered.length; segIdx++) {
    const seg = ordered[segIdx];
    const nextSeg = ordered[segIdx + 1];
    const resolved = resolveEffectiveSegmentTemplate(seg, template, style, allTemplates);
    const segTpl = resolved.template;
    const segStyle = resolved.style;

    const segStyleKey = JSON.stringify({
      tid: segTpl.id,
      f: segStyle.fontFamily,
      s: segStyle.fontSize,
      c: segStyle.color,
      b: segStyle.bold,
      i: segStyle.italic,
      bg: segStyle.background,
      bgc: segStyle.backgroundColor,
      bgo: segStyle.backgroundOpacity,
      ow: segStyle.outlineWidth,
      sd: segStyle.shadowDepth,
      al: segStyle.alignment,
      py: segStyle.positionY,
      mv: segStyle.marginV,
    });

    let styleName = styleKeyToName.get(segStyleKey);
    if (!styleName) {
      const safeId = segTpl.id.replace(/[^a-zA-Z0-9_-]/g, "_");
      styleName = `Tpl_${safeId}_${styleLines.length}`;
      styleKeyToName.set(segStyleKey, styleName);
      styleLines.push(buildAssStyleLine(styleName, segTpl, segStyle));
    }

    const fontFamily = segStyle.fontFamily || segTpl.fontFamily;
    const primaryColour = toAssColor(segStyle.color, "00");
    const highlightAss = toAssColor(segStyle.activeWordColor, "00").replace("&H00", "&H");
    const primaryAss = primaryColour.replace("&H00", "&H");
    const posX = Math.round((segStyle.positionX / 100) * 1920);
    const posY = Math.round((segStyle.positionY / 100) * 1080);

    const animType: TemplateAnimationType = segStyle.animationEnabled
      ? segTpl.animation.type
      : "none";
    const speed = Math.max(0.25, segStyle.animationSpeed || 1);
    const intensity = Math.max(0.25, segStyle.animationIntensity || 1);

    const startSec = Math.max(0, seg.start);
    let endSec = Math.max(startSec + 0.1, seg.end);
    // Transition rule: clamp end before next segment starts so different templates never overlap or flash
    if (nextSeg && endSec > nextSeg.start) {
      endSec = Math.max(startSec + 0.05, nextSeg.start);
    }

    const words = getEffectiveWords(seg, segStyle);
    const maxPerLine = Math.max(1, segStyle.maxWordsPerLine || segTpl.maxWordsPerLine);
    const lines = buildLinesFromWords(words, maxPerLine);
    const blurTag = segTpl.id === "neon-glow" ? "\\blur4" : "";

    if (animType === "pop-word" && words.length > 0) {
      const peakScale = Math.round(100 + 22 * intensity);
      const popMs = Math.round(140 / speed);
      for (const w of words) {
        const wStart = assTime(Math.max(startSec, w.start));
        const wEnd = assTime(Math.min(endSec, Math.max(w.start + 0.08, w.end)));
        const wordText = segStyle.uppercase ? w.text.toUpperCase() : w.text;
        const formatted = formatAssTextWithScriptFonts(wordText, fontFamily);
        const tag = `{\\pos(${posX},${posY})${blurTag}\\c${highlightAss}\\fscx85\\fscy85\\t(0,${popMs},\\fscx${peakScale}\\fscy${peakScale})\\t(${popMs},${popMs * 2},\\fscx100\\fscy100)}`;
        dialogues.push(`Dialogue: 0,${wStart},${wEnd},${styleName},,0,0,0,,${tag}${formatted}`);
      }
      continue;
    }

    const lineChunks = lines.map((line) =>
      line.words
        .map((w, idx) => {
          const text = segStyle.uppercase ? w.text.toUpperCase() : w.text;
          const formatted = formatAssTextWithScriptFonts(text, fontFamily);
          const relStart = Math.max(0, Math.round((w.start - startSec) * 1000));
          const relEnd = Math.max(relStart + 50, Math.round((w.end - startSec) * 1000));
          const durCs = Math.max(1, Math.round((w.end - w.start) * 100));

          if (animType === "karaoke-fill") {
            return `{\\kf${durCs}}${formatted}`;
          }
          if (animType === "word-highlight" || animType === "underline-sweep" || animType === "box-highlight" || animType === "gradient-pop") {
            return `{\\t(${relStart},${relStart + 1},\\c${highlightAss})\\t(${relEnd},${relEnd + 1},\\c${primaryAss})}${formatted}`;
          }
          if (animType === "typewriter") {
            return `{\\alpha&HFF&\\t(${relStart},${relStart + 1},\\alpha&H00&)}${formatted}`;
          }
          if (animType === "bounce") {
            const peak = Math.round(100 + 16 * intensity);
            return `{\\t(${relStart},${Math.round((relStart + relEnd) / 2)},\\fscx${peak}\\fscy${peak}\\c${highlightAss})\\t(${Math.round((relStart + relEnd) / 2)},${relEnd},\\fscx100\\fscy100\\c${primaryAss})}${formatted}`;
          }
          if (animType === "shake") {
            const rot = Math.round(4 * intensity);
            return `{\\t(${relStart},${Math.round((relStart + relEnd) / 2)},\\frz${rot}\\c${highlightAss})\\t(${Math.round((relStart + relEnd) / 2)},${relEnd},\\frz0\\c${primaryAss})}${formatted}`;
          }
          if (animType === "dual-color") {
            const col = idx % 2 === 0 ? primaryAss : highlightAss;
            return `{\\c${col}}${formatted}`;
          }
          return formatted;
        })
        .join(" ")
    );

    let prefixTag = `\\pos(${posX},${posY})${blurTag}`;
    if (animType === "fade") {
      const fadMs = Math.round(220 / speed);
      prefixTag += `\\fad(${fadMs},${fadMs})`;
    } else if (animType === "slide-up") {
      const moveMs = Math.round(220 / speed);
      const offsetPx = Math.round(26 * intensity);
      prefixTag = `\\move(${posX},${posY + offsetPx},${posX},${posY},0,${moveMs})\\fad(${moveMs},120)${blurTag}`;
    } else if (animType === "karaoke-fill") {
      prefixTag += `\\c${highlightAss}\\2c${primaryAss}`;
    }

    dialogues.push(
      `Dialogue: 0,${assTime(startSec)},${assTime(endSec)},${styleName},,0,0,0,,{${prefixTag}}${lineChunks.join("\\N")}`
    );
  }

  return (
    `[Script Info]\n` +
    `ScriptType: v4.00+\n` +
    `WrapStyle: 2\n` +
    `ScaledBorderAndShadow: yes\n` +
    `PlayResX: 1920\n` +
    `PlayResY: 1080\n\n` +
    `[V4+ Styles]\n` +
    `Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n` +
    `${styleLines.join("\n")}\n\n` +
    `[Events]\n` +
    `Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n` +
    `${dialogues.join("\n")}\n`
  );
}
