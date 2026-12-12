import type { CaptionSegment } from "./types";

export function mergeChunkSegments(chunks: Array<{ offset: number; segments: CaptionSegment[] }>, overlap = 1.5) {
  const merged: CaptionSegment[] = [];
  for (const chunk of chunks) {
    for (const segment of chunk.segments) {
      const candidate = { ...segment, id: `${chunk.offset}-${segment.id}` };
      const previous = merged.at(-1);
      if (previous && candidate.start < previous.end - 0.15) {
        const overlapText = longestSuffixPrefix(previous.text, candidate.text);
        if (overlapText) candidate.text = candidate.text.slice(overlapText.length).trimStart();
      }
      if (candidate.text) merged.push(candidate);
    }
  }
  return merged.filter((segment, index, all) => index === 0 || segment.start >= all[index - 1].end - overlap * 0.1);
}

function longestSuffixPrefix(a: string, b: string) {
  const left = a.toLowerCase().trim().split(/\s+/).slice(-8);
  const right = b.toLowerCase().trim().split(/\s+/);
  let longest = "";
  for (let i = 1; i <= Math.min(left.length, right.length); i++) {
    if (left.slice(-i).join(" ") === right.slice(0, i).join(" ")) longest = right.slice(0, i).join(" ");
  }
  return longest;
}

export function resegment(segments: CaptionSegment[], maxChars = 42) {
  const result: CaptionSegment[] = [];
  for (const segment of segments) {
    const words = segment.text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (next.length > maxChars && line) { lines.push(line); line = word; } else line = next;
    }
    if (line) lines.push(line);
    const text = lines.slice(0, 2).join("\n");
    const duration = Math.max(1, Math.min(6, segment.end - segment.start));
    const start = segment.start;
    const end = Math.max(start + duration, Math.min(segment.end, start + 6));
    result.push({ id: segment.id, start, end, text });
  }
  return result;
}
