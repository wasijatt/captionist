import type { CaptionSegment, CaptionStyle } from "./types";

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
    segments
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
    segments
      .map(
        (segment) =>
          `${formatTimestamp(segment.start, ".")} --> ${formatTimestamp(Math.max(segment.start + 0.1, segment.end), ".")}\n${segment.text}`
      )
      .join("\n\n") +
    "\n"
  );
}

export function toTxt(segments: CaptionSegment[]) {
  return segments.map((segment) => segment.text).join("\n");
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

function sanitizeAssText(text: string): string {
  return text
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

export function toAss(
  segments: CaptionSegment[],
  options: Partial<CaptionStyle> = {}
) {
  const position = options.position ?? "bottom";
  const alignment = position === "top" ? 8 : position === "middle" ? 5 : 2;
  const fontFamily = options.fontFamily ?? "Noto Sans";
  const fontSize = Math.max(16, Math.round(options.fontSize ?? 48));
  const primaryColour = toAssColor(options.color ?? "#FFFFFF", "00");
  const background = options.background ?? true;

  // In ASS v4+, BorderStyle=3 draws an opaque/translucent box using OutlineColour/BackColour;
  // BorderStyle=1 draws outlined text with a drop shadow.
  const borderStyle = background ? 3 : 1;
  const outlineColour = background ? "&H55000000" : "&H00000000";
  const backColour = background ? "&H55000000" : "&H80000000";
  const outlineWidth = background ? 8 : 2;
  const shadowDepth = background ? 0 : 2;
  const marginV = position === "middle" ? 0 : 54;

  const style = `Style: Default,${fontFamily},${fontSize},${primaryColour},&H000000FF,${outlineColour},${backColour},0,0,0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadowDepth},${alignment},48,48,${marginV},1`;

  const events = segments
    .filter((segment) => segment.text.trim().length > 0)
    .map((segment) => {
      const startSec = Math.max(0, segment.start);
      const endSec = Math.max(startSec + 0.1, segment.end);
      const start = assTime(startSec);
      const end = assTime(endSec);
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${sanitizeAssText(segment.text)}`;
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
