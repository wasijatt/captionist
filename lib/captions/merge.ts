import type { CaptionSegment, WordTiming } from "./types";
import { alignCleanedWordsDP, buildLinesFromWords } from "./align";

export interface DroppedSegmentLog {
  chunkOffset: number;
  segmentId: string;
  reason: string;
  text: string;
}

/**
 * Align display text tokens to existing word timings (or distribute evenly across [start, end]).
 */
export function alignWordsToText(
  text: string,
  start: number,
  end: number,
  existingWords?: WordTiming[]
): WordTiming[] {
  return alignCleanedWordsDP(text, existingWords, start, end);
}

/**
 * Split a caption segment cleanly into two segments at its midpoint or closest word boundary.
 */
export function splitSegment(segment: CaptionSegment): [CaptionSegment, CaptionSegment] | null {
  const tokens = segment.text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;

  const words = alignWordsToText(segment.text, segment.start, segment.end, segment.words);
  const splitIdx = Math.ceil(tokens.length / 2);
  const leftWords = words.slice(0, splitIdx);
  const rightWords = words.slice(splitIdx);
  const splitTime = Number(
    Math.max(
      segment.start + 0.1,
      Math.min(segment.end - 0.1, leftWords[leftWords.length - 1]?.end ?? (segment.start + segment.end) / 2)
    ).toFixed(3)
  );

  const left: CaptionSegment = {
    ...segment,
    id: `${segment.id}-a`,
    start: segment.start,
    end: splitTime,
    text: leftWords.map((w) => w.text).join(" "),
    words: leftWords,
    lines: buildLinesFromWords(leftWords),
  };
  const right: CaptionSegment = {
    ...segment,
    id: `${segment.id}-b`,
    start: splitTime,
    end: Math.max(splitTime + 0.1, segment.end),
    text: rightWords.map((w) => w.text).join(" "),
    words: rightWords,
    lines: buildLinesFromWords(rightWords),
  };
  return [left, right];
}

/**
 * Merge two adjacent caption segments into one combined segment.
 */
export function mergeAdjacentSegments(a: CaptionSegment, b: CaptionSegment): CaptionSegment {
  const combinedText = `${a.text.trim()} ${b.text.trim()}`.trim();
  const start = Math.min(a.start, b.start);
  const end = Math.max(a.end, b.end);
  const wordsA = a.words ?? alignWordsToText(a.text, a.start, a.end);
  const wordsB = b.words ?? alignWordsToText(b.text, b.start, b.end);

  return {
    ...a,
    start,
    end,
    text: combinedText,
    words: [...wordsA, ...wordsB],
    confidence:
      typeof a.confidence === "number" && typeof b.confidence === "number"
        ? Number(((a.confidence + b.confidence) / 2).toFixed(3))
        : a.confidence ?? b.confidence,
    needsReview: Boolean(a.needsReview || b.needsReview),
  };
}

function normalizeToken(token: string): string {
  return token
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const cols = b.length + 1;
  const dp: number[] = Array.from({ length: cols }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function tokensFuzzyEqual(a: string, b: string): boolean {
  const na = normalizeToken(a);
  const nb = normalizeToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4) {
    return editDistance(na, nb) <= 1;
  }
  return false;
}

function countOverlappingPrefixWords(previousText: string, candidateText: string): number {
  const left = previousText.trim().split(/\s+/).filter(Boolean).slice(-12);
  const right = candidateText.trim().split(/\s+/).filter(Boolean);
  if (!left.length || !right.length) return 0;

  const maxK = Math.min(left.length, right.length);
  for (let k = maxK; k >= 1; k--) {
    let allMatch = true;
    for (let i = 0; i < k; i++) {
      if (!tokensFuzzyEqual(left[left.length - k + i], right[i])) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return k;
  }
  return 0;
}

function fuzzyWordContainment(previousText: string, candidateText: string): number {
  const prevTokens = previousText.trim().split(/\s+/).map(normalizeToken).filter(Boolean);
  const candTokens = candidateText.trim().split(/\s+/).map(normalizeToken).filter(Boolean);
  if (!candTokens.length) return 1;
  let matched = 0;
  for (const candTok of candTokens) {
    if (prevTokens.some((prevTok) => tokensFuzzyEqual(prevTok, candTok))) {
      matched += 1;
    }
  }
  return matched / candTokens.length;
}

function logDrop(
  logList: DroppedSegmentLog[] | undefined,
  chunkOffset: number,
  segment: CaptionSegment,
  reason: string
) {
  const entry: DroppedSegmentLog = {
    chunkOffset,
    segmentId: segment.id,
    reason,
    text: segment.text,
  };
  logList?.push(entry);
  console.info("[Captionist][merge] Dropped segment", entry);
}

/**
 * Merge chunk segments across 3s overlap windows using timestamp + fuzzy word matching.
 * Never drops segments silently; when unsure, keeps words rather than deleting them.
 */
export function mergeChunkSegments(
  chunks: Array<{ offset: number; segments: CaptionSegment[] }>,
  overlap = 3.0,
  dropLog?: DroppedSegmentLog[]
): CaptionSegment[] {
  const merged: CaptionSegment[] = [];

  for (const chunk of chunks) {
    for (const raw of chunk.segments) {
      const candidate: CaptionSegment = {
        ...raw,
        id: raw.id.startsWith(`${chunk.offset}-`) ? raw.id : `${chunk.offset}-${raw.id}`,
        text: raw.text.trim(),
      };

      if (!candidate.text) {
        logDrop(dropLog, chunk.offset, candidate, "empty-text");
        continue;
      }

      const previous = merged.at(-1);
      if (previous && candidate.start < previous.end + Math.min(0.5, overlap * 0.25)) {
        const overlappingTime = previous.end - candidate.start;

        if (overlappingTime > -0.25) {
          const containment = fuzzyWordContainment(previous.text, candidate.text);
          if (containment >= 0.85 && candidate.end <= previous.end + 0.5) {
            logDrop(
              dropLog,
              chunk.offset,
              candidate,
              `duplicate-overlap-containment(${containment.toFixed(2)})`
            );
            continue;
          }
        }

        const matchedWords = countOverlappingPrefixWords(previous.text, candidate.text);
        if (matchedWords > 0) {
          const words = candidate.text.split(/\s+/).filter(Boolean);
          const remaining = words.slice(matchedWords).join(" ").trim();
          if (!remaining) {
            logDrop(dropLog, chunk.offset, candidate, `overlap-prefix-consumed(${matchedWords}-words)`);
            continue;
          }
          candidate.text = remaining;
          if (candidate.words && candidate.words.length === words.length) {
            candidate.words = candidate.words.slice(matchedWords);
          }
          if (candidate.start < previous.end) {
            candidate.start = Number(
              Math.min(Math.max(previous.end, candidate.start), Math.max(previous.end, candidate.end - 0.3)).toFixed(3)
            );
          }
        } else if (candidate.start < previous.end) {
          if (candidate.end > previous.end + 0.2) {
            candidate.start = Number(previous.end.toFixed(3));
          }
        }
      }

      if (candidate.end <= candidate.start) {
        candidate.end = Number((candidate.start + 0.5).toFixed(3));
      }

      merged.push(candidate);
    }
  }

  return merged.sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));
}

function wrapWords(words: string[], maxChars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Format captions into <= 2-line cues of `maxChars` per line, splitting long segments into
 * consecutive timed cues using word-level timings when available instead of truncating text.
 */
export function resegment(segments: CaptionSegment[], maxChars = 42): CaptionSegment[] {
  const result: CaptionSegment[] = [];

  for (const segment of segments) {
    const words = segment.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;

    const lines = wrapWords(words, maxChars);
    const totalDuration = Math.max(0.5, segment.end - segment.start);
    const alignedWords = alignWordsToText(segment.text, segment.start, segment.end, segment.words);

    if (lines.length <= 2 && totalDuration <= 7) {
      result.push({
        ...segment,
        text: lines.join("\n"),
        words: alignedWords,
        lines: buildLinesFromWords(alignedWords),
        start: Number(segment.start.toFixed(3)),
        end: Number(Math.max(segment.start + 0.5, segment.end).toFixed(3)),
      });
      continue;
    }

    const lineGroups: string[][] = [];
    for (let i = 0; i < lines.length; i += 2) {
      lineGroups.push(lines.slice(i, i + 2));
    }

    let wordCursor = 0;
    for (let idx = 0; idx < lineGroups.length; idx++) {
      const groupText = lineGroups[idx].join("\n");
      const groupWordCount = groupText.split(/\s+/).filter(Boolean).length;
      const sliceWords = alignedWords.slice(wordCursor, wordCursor + groupWordCount);
      wordCursor += groupWordCount;

      const start = sliceWords[0]?.start ?? segment.start;
      const end =
        idx === lineGroups.length - 1
          ? Math.max(start + 0.4, segment.end)
          : Math.max(start + 0.4, sliceWords[sliceWords.length - 1]?.end ?? start + 0.5);

      result.push({
        ...segment,
        id: lineGroups.length === 1 ? segment.id : `${segment.id}-p${idx + 1}`,
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text: groupText,
        words: sliceWords,
        lines: buildLinesFromWords(sliceWords),
      });
    }
  }

  return result.sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));
}

/**
 * Re-segment captions to at most `wordsPerCaption` words per cue using word-level timings,
 * without calling the AI pipeline again.
 */
export function resegmentByWordCount(
  segments: CaptionSegment[],
  wordsPerCaption = 5
): CaptionSegment[] {
  const limit = Math.max(2, Math.min(10, Math.round(wordsPerCaption)));
  const result: CaptionSegment[] = [];

  for (const seg of segments) {
    const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const aligned = alignWordsToText(seg.text, seg.start, seg.end, seg.words);

    if (aligned.length <= limit) {
      result.push({
        ...seg,
        words: aligned,
        lines: buildLinesFromWords(aligned, limit),
      });
      continue;
    }

    const totalChunks = Math.ceil(aligned.length / limit);
    const chunkSize = Math.ceil(aligned.length / totalChunks);

    for (let i = 0, part = 0; i < aligned.length; i += chunkSize, part += 1) {
      const slice = aligned.slice(i, i + chunkSize);
      const start = slice[0].start;
      const end = Math.max(start + 0.25, slice[slice.length - 1].end);
      result.push({
        ...seg,
        id: `${seg.id}-w${part + 1}`,
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        text: slice.map((w) => w.text).join(" "),
        words: slice,
        lines: buildLinesFromWords(slice, limit),
      });
    }
  }

  return result.sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));
}
