import type { CaptionSegment } from "./types";

export function formatTimestamp(seconds: number, separator = ",") {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}${separator}${String(millis).padStart(3, "0")}`;
}

export function toSrt(segments: CaptionSegment[]) {
  return segments.map((segment, index) => `${index + 1}\n${formatTimestamp(segment.start)} --> ${formatTimestamp(segment.end)}\n${segment.text}`).join("\n\n") + "\n";
}

export function toVtt(segments: CaptionSegment[]) {
  return "WEBVTT\n\n" + segments.map((segment) => `${formatTimestamp(segment.start, ".")} --> ${formatTimestamp(segment.end, ".")}\n${segment.text}`).join("\n\n") + "\n";
}

export function toTxt(segments: CaptionSegment[]) {
  return segments.map((segment) => segment.text).join("\n");
}

export function toAss(segments: CaptionSegment[], options: { fontSize?: number; color?: string; background?: boolean; position?: "top" | "middle" | "bottom"; rtl?: boolean } = {}) {
  const alignment = options.position === "top" ? 8 : options.position === "middle" ? 5 : 2;
  const color = (options.color ?? "&HFFFFFF").replace("#", "&H");
  const fontSize = options.fontSize ?? 24;
  const back = options.background ? "&H80000000" : "&H00000000";
  const style = `Style: Default,Arial,${fontSize},${color},&H000000FF,&H000000,&H${back},0,0,0,0,100,100,0,0,1,1,1,${alignment},10,10,10,1`;
  const events = segments.map((segment) => {
    const start = assTime(segment.start);
    const end = assTime(segment.end);
    return `Dialogue: 0,${start},${end},Default,,0,0,0,,${segment.text.replace(/\n/g, "\\N")}`;
  }).join("\n");
  return `[Script Info]\nScriptType: v4.00+\nWrapStyle: 2\nPlayResX: 1920\nPlayResY: 1080\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\n${style}\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n${events}\n`;
}

function assTime(seconds: number) {
  const centiseconds = Math.floor(Math.max(0, seconds) * 100);
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const secs = Math.floor((centiseconds % 6000) / 100);
  const cs = centiseconds % 100;
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}
