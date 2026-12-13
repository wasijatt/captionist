import type { CaptionSegment } from "./types";

export interface DroppedSegmentLog {
  chunkOffset: number;
  segmentId: string;
  reason: string;
  text: string;
}

/**
 * Normalize a token for fuzzy overlap matching without mutating display text.
 */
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

/**
 * Count how many leading words of `candidateText` overlap with the trailing words of `previousText`.
 */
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

/**
 * Compute Jaccard word similarity between two segments for full-duplicate checks.
 */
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
  console.info("[CaptionForge][merge] Dropped segment", entry);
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

        // Only drop an entire segment if it overlaps in time AND nearly all its words already exist in previous.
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
          if (candidate.start < previous.end) {
            candidate.start = Number(
              Math.min(Math.max(previous.end, candidate.start), Math.max(previous.end, candidate.end - 0.3)).toFixed(3)
            );
          }
        } else if (candidate.start < previous.end) {
          // No clear fuzzy word match: keep all words, adjusting start slightly to preserve monotonic playback.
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

  return merged;
}

/**
 * Wrap text into lines of at most `maxChars` characters without ever discarding words.
 */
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
 * consecutive timed cues instead of truncating text.
 */
export function resegment(segments: CaptionSegment[], maxChars = 42): CaptionSegment[] {
  const result: CaptionSegment[] = [];

  for (const segment of segments) {
    const words = segment.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;

    const lines = wrapWords(words, maxChars);
    const totalDuration = Math.max(0.5, segment.end - segment.start);

    if (lines.length <= 2 && totalDuration <= 7) {
      result.push({
        ...segment,
        text: lines.join("\n"),
        start: Number(segment.start.toFixed(3)),
        end: Number(Math.max(segment.start + 0.5, segment.end).toFixed(3)),
      });
      continue;
    }

    // Group lines into 2-line cues and distribute timestamps proportionally by character length.
    const lineGroups: string[][] = [];
    for (let i = 0; i < lines.length; i += 2) {
      lineGroups.push(lines.slice(i, i + 2));
    }

    const totalChars = Math.max(
      1,
      lineGroups.reduce((sum, group) => sum + group.join(" ").length, 0)
    );
    let cursor = segment.start;

    for (let idx = 0; idx < lineGroups.length; idx++) {
      const groupText = lineGroups[idx].join("\n");
      const weight = Math.max(1, groupText.length) / totalChars;
      const sliceDuration =
        idx === lineGroups.length - 1
          ? Math.max(0.5, segment.end - cursor)
          : Math.max(0.5, totalDuration * weight);
      const end =
        idx === lineGroups.length - 1
          ? Number(Math.max(cursor + 0.5, segment.end).toFixed(3))
          : Number(Math.min(segment.end, cursor + sliceDuration).toFixed(3));

      result.push({
        ...segment,
        id: lineGroups.length === 1 ? segment.id : `${segment.id}-p${idx + 1}`,
        start: Number(cursor.toFixed(3)),
        end,
        text: groupText,
      });
      cursor = end;
    }
  }

  return result;
}
