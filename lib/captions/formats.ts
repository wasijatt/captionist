import type { CaptionAlignment, CaptionPosition, CaptionSegment, CaptionStyle } from "./types";

function sortSegmentsChronologically(segments: CaptionSegment[]): CaptionSegment[] {
  return [...segments]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));
}

export function formatTimestamp(seconds: number, separator = ",") {
  const totalMillis = Math.round(Math.max(0, seconds) * 1000);
  const hours = Math.floor(totalMillis / 3_600_000);
  const minutes = Math.floor((totalMillis % 3_600_000) / 60_000);
  const secs = Math.floor((totalMillis % 60_000) / 1000);
  const millis = totalMillis % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}${separator}${String(millis).padStart(3, "0")}`;
}

export function toSrt(segments: CaptionSegment[]) {
  return (
    sortSegmentsChronologically(segments)
      .map(
        (segment, index) =>
          `${index + 1}\n${formatTimestamp(segment.start)} --> ${formatTimestamp(Math.max(segment.start + 0.1, segment.end))}\n${segment.text}`
      )
      .join("\n\n") + "\n"
  );
}

export function toVtt(segments: CaptionSegment[]) {
  return (
    "WEBVTT\n\n" +
    sortSegmentsChronologically(segments)
      .map(
        (segment) =>
          `${formatTimestamp(segment.start, ".")} --> ${formatTimestamp(Math.max(segment.start + 0.1, segment.end), ".")}\n${segment.text}`
      )
      .join("\n\n") +
    "\n"
  );
}

export function toTxt(segments: CaptionSegment[]) {
  return sortSegmentsChronologically(segments)
    .map((segment) => segment.text)
    .join("\n");
}

/**
 * Convert CSS #RRGGBB or ASS &H... color into valid 8-hex-digit ASS &HAABBGGRR format.
 */
export function toAssColor(color: string, alphaHex = "00"): string {
  const trimmed = color.trim();
  if (/^&H[0-9a-fA-F]{8}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^&H[0-9a-fA-F]{6}$/.test(trimmed)) {
    return `&H${alphaHex.toUpperCase()}${trimmed.slice(2).toUpperCase()}`;
  }
  const hex = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    const rr = hex.slice(0, 2);
    const gg = hex.slice(2, 4);
    const bb = hex.slice(4, 6);
    return `&H${alphaHex.toUpperCase()}${bb.toUpperCase()}${gg.toUpperCase()}${rr.toUpperCase()}`;
  }
  return `&H${alphaHex.toUpperCase()}FFFFFF`;
}

function opacityToAssAlphaHex(opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  // ASS alpha is inverted: 00 = fully opaque, FF = fully transparent.
  const assAlpha = Math.round((1 - clamped) * 255);
  return assAlpha.toString(16).padStart(2, "0").toUpperCase();
}

function getAssAlignment(position: CaptionPosition, alignment: CaptionAlignment): number {
  const col = alignment === "left" ? 1 : alignment === "right" ? 3 : 2;
  if (position === "bottom") return col; // 1, 2, 3
  if (position === "middle") return col + 3; // 4, 5, 6
  return col + 6; // 7, 8, 9
}

/**
 * Inject ASS {\fn...} font-override tags around Arabic/Urdu, Devanagari, or Latin runs
 * when they differ from the base font so libass in ffmpeg.wasm never renders empty boxes.
 */
export function formatAssTextWithScriptFonts(text: string, defaultFontFamily: string): string {
  const escaped = text.replace(/\{/g, "\\{").replace(/\}/g, "\\}");
  const lines = escaped.split(/\r?\n/);

  const styledLines = lines.map((line) =>
    line.replace(
      /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*|[\u0900-\u097F]+(?:\s+[\u0900-\u097F]+)*|[A-Za-z]+(?:\s+[A-Za-z]+)*)/g,
      (run) => {
        const firstCode = run.charCodeAt(0);
        if (firstCode >= 0x0600 && firstCode <= 0xfeff) {
          return defaultFontFamily === "Noto Sans Arabic"
            ? run
            : `{\\fnNoto Sans Arabic}${run}{\\fn${defaultFontFamily}}`;
        }
        if (firstCode >= 0x0900 && firstCode <= 0x097f) {
          return defaultFontFamily === "Noto Sans Devanagari"
            ? run
            : `{\\fnNoto Sans Devanagari}${run}{\\fn${defaultFontFamily}}`;
        }
        if (
          defaultFontFamily === "Noto Sans Arabic" ||
          defaultFontFamily === "Noto Sans Devanagari"
        ) {
          return `{\\fnNoto Sans}${run}{\\fn${defaultFontFamily}}`;
        }
        return run;
      }
    )
  );

  return styledLines.join("\\N");
}

export function toAss(
  segments: CaptionSegment[],
  options: Partial<CaptionStyle> = {}
) {
  const position = options.position ?? "bottom";
  const alignment = options.alignment ?? "center";
  const assAlign = getAssAlignment(position, alignment);
  const fontFamily = options.fontFamily ?? "Poppins";
  const fontSize = Math.max(16, Math.round(options.fontSize ?? 48));
  const boldFlag = options.bold ? -1 : 0;
  const italicFlag = options.italic ? -1 : 0;
  const primaryColour = toAssColor(options.color ?? "#FFFFFF", "00");
  const background = options.background ?? true;
  const bgAlpha = opacityToAssAlphaHex(options.backgroundOpacity ?? 0.72);
  const bgColor = toAssColor(options.backgroundColor ?? "#000000", bgAlpha);

  const borderStyle = background ? 3 : 1;
  const outlineColour = background ? bgColor : "&H00000000";
  const backColour = background ? bgColor : "&H80000000";
  const outlineWidth = background
    ? Math.max(6, Math.round((options.outlineWidth ?? 2) + 6))
    : Math.max(0, options.outlineWidth ?? 2);
  const shadowDepth = background ? 0 : Math.max(0, options.shadowDepth ?? 1);
  const marginV = position === "middle" ? 0 : Math.max(12, Math.round(options.marginV ?? 64));

  const style = `Style: Default,${fontFamily},${fontSize},${primaryColour},&H000000FF,${outlineColour},${backColour},${boldFlag},${italicFlag},0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadowDepth},${assAlign},56,56,${marginV},1`;

  const hasCustomPos =
    typeof options.positionX === "number" &&
    typeof options.positionY === "number" &&
    (options.positionX !== 50 || (position === "bottom" && options.positionY !== 82));
  const posX = Math.round(((options.positionX ?? 50) / 100) * 1920);
  const posY = Math.round(((options.positionY ?? 82) / 100) * 1080);

  const ordered = sortSegmentsChronologically(segments);
  const events = ordered
    .map((segment) => {
      const startSec = Math.max(0, segment.start);
      const endSec = Math.max(startSec + 0.1, segment.end);
      const start = assTime(startSec);
      const end = assTime(endSec);
      const rawText = options.uppercase ? segment.text.toUpperCase() : segment.text;
      const styledText = formatAssTextWithScriptFonts(rawText, fontFamily);
      const prefix = hasCustomPos ? `{\\pos(${posX},${posY})}` : "";
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${prefix}${styledText}`;
    })
    .join("\n");

  return (
    `[Script Info]\n` +
    `ScriptType: v4.00+\n` +
    `WrapStyle: 2\n` +
    `ScaledBorderAndShadow: yes\n` +
    `PlayResX: 1920\n` +
    `PlayResY: 1080\n\n` +
    `[V4+ Styles]\n` +
    `Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n` +
    `${style}\n\n` +
    `[Events]\n` +
    `Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n` +
    `${events}\n`
  );
}

export function assTime(seconds: number) {
  const centiseconds = Math.round(Math.max(0, seconds) * 100);
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const secs = Math.floor((centiseconds % 6000) / 100);
  const cs = centiseconds % 100;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}
