import { alignWordsToText } from "./merge";
import { buildLinesFromWords } from "./align";
import {
  type CaptionLineSettings,
  type CaptionSegment,
  DEFAULT_CAPTION_LINE_SETTINGS,
  type WordTiming,
} from "./types";

const ONE_FRAME_SECONDS = 1 / 30; // ~0.033s minimum gap between lines

const TIGHT_TWO_WORD_PHRASES = new Set([
  "ke liye",
  "ke baad",
  "ke sath",
  "ke saath",
  "ke bare",
  "ke andar",
  "ke upar",
  "ke neeche",
  "ke peeche",
  "ke samne",
  "ke saamne",
  "ke ilawa",
  "ke bajaye",
  "ye hai",
  "wo hai",
  "kya hai",
  "nahi hai",
  "ho gaya",
  "ho gayi",
  "ho gaye",
  "kar raha",
  "kar rahi",
  "kar rahe",
  "ja raha",
  "ja rahi",
  "ja rahe",
  "aa raha",
  "aa rahi",
  "aa rahe",
]);

const URDU_POSTPOSITIONS = new Set([
  "ka",
  "ki",
  "ke",
  "ko",
  "se",
  "mein",
  "main",
  "par",
  "pe",
  "tak",
  "ne",
]);

const ENGLISH_ARTICLES = new Set(["a", "an", "the"]);
const TITLES = new Set([
  "mr",
  "mrs",
  "ms",
  "miss",
  "dr",
  "prof",
  "sir",
  "madam",
  "ustad",
  "molana",
  "maulana",
  "haji",
  "chaudhry",
  "sardar",
  "sheikh",
  "quaid",
  "allama",
]);
const UNITS_REGEX =
  /^(%|percent|px|ms|s|sec|secs|second|seconds|min|mins|minute|minutes|hour|hours|hr|hrs|kg|g|km|m|cm|mm|mb|gb|tb|rs|pkr|usd|inr|k|b|lakh|crore|hazaar|hundred|thousand|million|billion)$/i;

function stripPunct(token: string): string {
  return token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function endsWithBreakPunctuation(token: string): boolean {
  return /[.?!,;:]["'”’)\]]*$/.test(token.trim());
}

/**
 * Determine whether splitting between `left` and `right` would break a tightly-bound pair.
 */
function isTightlyBoundPair(left: string, right: string): boolean {
  const l = stripPunct(left);
  const r = stripPunct(right);
  if (!l || !r) return false;

  // Never split across an internal word without end punctuation if it forms a known phrase
  if (!endsWithBreakPunctuation(left)) {
    if (TIGHT_TWO_WORD_PHRASES.has(`${l} ${r}`)) return true;
    if (ENGLISH_ARTICLES.has(l)) return true;
    if (TITLES.has(l)) return true;
    if (/^\d+(?:[.,]\d+)?$/.test(l) && UNITS_REGEX.test(r)) return true;
    if (URDU_POSTPOSITIONS.has(r) && !URDU_POSTPOSITIONS.has(l)) return true;
  }
  return false;
}

/**
 * Compute boolean array `canBreakAfter[i]` for `0 <= i < words.length - 1`,
 * respecting quotes, tightly-bound pairs, and hard pause boundaries.
 */
function computeAllowedBreaks(
  words: WordTiming[],
  settings: CaptionLineSettings
): { canBreakAfter: boolean[]; pauseAfter: boolean[] } {
  const n = words.length;
  const canBreakAfter = Array(Math.max(0, n - 1)).fill(true);
  const pauseAfter = Array(Math.max(0, n - 1)).fill(false);

  const pauseThresholdSec = settings.pauseThresholdMs / 1000;
  let quoteDepth = 0;

  for (let i = 0; i < n - 1; i++) {
    const curText = words[i].text;
    const nextText = words[i + 1].text;

    // Track quote spans ("..." or “...”)
    const openQuotes = (curText.match(/[“"]/g) ?? []).length;
    if (openQuotes % 2 === 1) {
      quoteDepth = quoteDepth === 0 ? 1 : 0;
    }

    const gap = words[i + 1].start - words[i].end;
    if (settings.breakAtPauses && gap > pauseThresholdSec) {
      pauseAfter[i] = true;
      canBreakAfter[i] = true;
      continue;
    }

    if (settings.wordsPerLine <= 1) {
      canBreakAfter[i] = true;
      continue;
    }

    if (quoteDepth > 0 || isTightlyBoundPair(curText, nextText)) {
      canBreakAfter[i] = false;
    }
  }

  return { canBreakAfter, pauseAfter };
}

function lineCharLength(words: WordTiming[]): number {
  return words.map((w) => w.text).join(" ").length;
}

function lineDuration(words: WordTiming[]): number {
  if (!words.length) return 0;
  return Math.max(0.05, words[words.length - 1].end - words[0].start);
}

/**
 * Split a contiguous pause-free span into balanced lines respecting max words, max chars,
 * max duration, punctuation, tightly-bound pairs, and avoiding 1-word orphan last lines.
 */
function splitSpanToLines(
  words: WordTiming[],
  canBreakAfter: boolean[],
  settings: CaptionLineSettings
): WordTiming[][] {
  if (words.length === 0) return [];
  const maxWords = Math.max(1, Math.min(12, Math.round(settings.wordsPerLine)));
  const maxChars = Math.max(10, Math.round(settings.maxCharsPerLine));
  const maxDur = Math.max(0.8, settings.maxDurationSeconds);

  const fitsConstraints = (slice: WordTiming[]) =>
    slice.length <= maxWords &&
    (slice.length === 1 || lineCharLength(slice) <= maxChars) &&
    (slice.length === 1 || lineDuration(slice) <= maxDur);

  if (fitsConstraints(words)) {
    return [words];
  }

  const lines: WordTiming[][] = [];
  let startIdx = 0;

  while (startIdx < words.length) {
    const remaining = words.length - startIdx;
    if (fitsConstraints(words.slice(startIdx))) {
      lines.push(words.slice(startIdx));
      break;
    }

    // Target balanced count for remaining words when balanceLines is enabled
    const minChunksNeeded = Math.max(2, Math.ceil(remaining / maxWords));
    let targetLen = settings.balanceLines
      ? Math.ceil(remaining / minChunksNeeded)
      : maxWords;
    targetLen = Math.max(1, Math.min(maxWords, targetLen));

    // Shrink targetLen if chars or duration exceed limits
    while (
      targetLen > 1 &&
      (lineCharLength(words.slice(startIdx, startIdx + targetLen)) > maxChars ||
        lineDuration(words.slice(startIdx, startIdx + targetLen)) > maxDur)
    ) {
      targetLen -= 1;
    }

    let cutEnd = startIdx + targetLen; // exclusive

    // Prevent leaving a 1-word orphan at the very end when maxWords >= 2 and remaining >= 2
    if (
      settings.balanceLines &&
      maxWords >= 2 &&
      remaining - targetLen === 1 &&
      targetLen >= 2
    ) {
      cutEnd = startIdx + targetLen - 1;
    }

    // Prefer punctuation break near cutEnd (within [startIdx + 1, min(words.length - 1, startIdx + maxWords)])
    const maxAllowedEnd = Math.min(words.length, startIdx + maxWords);
    let bestCut = cutEnd;

    if (settings.breakAtPunctuation) {
      let bestScore = Number.NEGATIVE_INFINITY;
      for (let cand = Math.max(startIdx + 1, cutEnd - 2); cand <= maxAllowedEnd; cand++) {
        if (cand < words.length && !canBreakAfter[cand - 1]) continue;
        const slice = words.slice(startIdx, cand);
        if (!fitsConstraints(slice)) continue;
        if (settings.balanceLines && maxWords >= 2 && words.length - cand === 1 && cand - startIdx >= 2) {
          continue;
        }
        let score = -Math.abs(cand - cutEnd) * 2;
        if (endsWithBreakPunctuation(words[cand - 1].text)) {
          score += 5;
        }
        if (score > bestScore) {
          bestScore = score;
          bestCut = cand;
        }
      }
    }

    // Ensure tightly-bound pair is not broken unless no alternative fits
    if (bestCut < words.length && !canBreakAfter[bestCut - 1]) {
      let adjusted = -1;
      for (let delta = 1; delta <= 2; delta++) {
        if (
          bestCut - delta > startIdx &&
          canBreakAfter[bestCut - delta - 1] &&
          fitsConstraints(words.slice(startIdx, bestCut - delta))
        ) {
          adjusted = bestCut - delta;
          break;
        }
        if (
          bestCut + delta <= maxAllowedEnd &&
          (bestCut + delta === words.length || canBreakAfter[bestCut + delta - 1]) &&
          fitsConstraints(words.slice(startIdx, bestCut + delta))
        ) {
          adjusted = bestCut + delta;
          break;
        }
      }
      if (adjusted > startIdx) {
        bestCut = adjusted;
      }
    }

    // Final safety: never emit 0-length slice
    if (bestCut <= startIdx) {
      bestCut = Math.min(words.length, startIdx + 1);
    }

    lines.push(words.slice(startIdx, bestCut));
    startIdx = bestCut;
  }

  return lines;
}

function segmentUnlockedRun(
  runSegments: CaptionSegment[],
  settings: CaptionLineSettings,
  minStartBound: number,
  maxEndBound: number | null
): CaptionSegment[] {
  const allWords: WordTiming[] = [];
  const templateSeg = runSegments[0];

  for (const seg of runSegments) {
    const cleanText = seg.text.trim();
    if (!cleanText) continue;
    const aligned = alignWordsToText(cleanText, seg.start, seg.end, seg.words);
    allWords.push(...aligned);
  }

  if (!allWords.length) return [];

  const { canBreakAfter, pauseAfter } = computeAllowedBreaks(allWords, settings);

  // Split first at hard pauses (> pauseThresholdMs)
  const pauseGroups: Array<{ words: WordTiming[]; startIdx: number }> = [];
  let groupStart = 0;
  for (let i = 0; i < allWords.length - 1; i++) {
    if (pauseAfter[i]) {
      pauseGroups.push({ words: allWords.slice(groupStart, i + 1), startIdx: groupStart });
      groupStart = i + 1;
    }
  }
  pauseGroups.push({ words: allWords.slice(groupStart), startIdx: groupStart });

  // Split each pause-free group into balanced lines
  let lineGroups: Array<{ words: WordTiming[]; hasPauseAfter: boolean }> = [];
  for (let g = 0; g < pauseGroups.length; g++) {
    const group = pauseGroups[g];
    const subCanBreak = canBreakAfter.slice(
      group.startIdx,
      group.startIdx + Math.max(0, group.words.length - 1)
    );
    const split = splitSpanToLines(group.words, subCanBreak, settings);
    split.forEach((lineWords, idx) => {
      const isLastInGroup = idx === split.length - 1;
      const hasPause = isLastInGroup && g < pauseGroups.length - 1;
      lineGroups.push({ words: lineWords, hasPauseAfter: hasPause });
    });
  }

  // Merge lines shorter than minDurationSeconds with a neighbour if no pause and within limits
  const minDur = Math.max(0.2, settings.minDurationSeconds);
  const maxWords = Math.max(1, Math.min(12, Math.round(settings.wordsPerLine)));
  const maxDur = Math.max(0.8, settings.maxDurationSeconds);
  const merged: Array<{ words: WordTiming[]; hasPauseAfter: boolean }> = [];

  for (let i = 0; i < lineGroups.length; i++) {
    const cur = lineGroups[i];
    const curDur = lineDuration(cur.words);
    const prev = merged.at(-1);

    if (
      curDur < minDur &&
      prev &&
      !prev.hasPauseAfter &&
      prev.words.length + cur.words.length <= maxWords &&
      lineDuration([...prev.words, ...cur.words]) <= maxDur
    ) {
      prev.words = [...prev.words, ...cur.words];
      prev.hasPauseAfter = cur.hasPauseAfter;
      continue;
    }

    if (
      curDur < minDur &&
      !cur.hasPauseAfter &&
      i + 1 < lineGroups.length &&
      cur.words.length + lineGroups[i + 1].words.length <= maxWords &&
      lineDuration([...cur.words, ...lineGroups[i + 1].words]) <= maxDur
    ) {
      lineGroups[i + 1] = {
        words: [...cur.words, ...lineGroups[i + 1].words],
        hasPauseAfter: lineGroups[i + 1].hasPauseAfter,
      };
      continue;
    }

    merged.push({ ...cur });
  }
  lineGroups = merged;

  // Assign monotonic non-overlapping timestamps with >= 1 frame gap and >= minDur when room exists
  const output: CaptionSegment[] = [];
  let minCursor = minStartBound;

  for (let i = 0; i < lineGroups.length; i++) {
    const lw = lineGroups[i].words;
    let start = Math.max(minCursor, lw[0].start);
    let end = Math.max(start + 0.2, lw[lw.length - 1].end);

    const nextStart = i + 1 < lineGroups.length ? lineGroups[i + 1].words[0].start : maxEndBound;
    if (end - start < minDur) {
      const targetEnd = start + minDur;
      if (nextStart === null || targetEnd <= nextStart - ONE_FRAME_SECONDS) {
        end = targetEnd;
      } else if (nextStart - ONE_FRAME_SECONDS > start + 0.15) {
        end = nextStart - ONE_FRAME_SECONDS;
      }
    }

    if (nextStart !== null && end > nextStart - ONE_FRAME_SECONDS) {
      end = Math.max(start + 0.12, nextStart - ONE_FRAME_SECONDS);
    }
    if (maxEndBound !== null && end > maxEndBound - ONE_FRAME_SECONDS) {
      end = Math.max(start + 0.12, maxEndBound - ONE_FRAME_SECONDS);
    }

    const text = lw.map((w) => w.text).join(" ");
    const adjustedWords = alignWordsToText(text, start, end, lw);

    output.push({
      ...templateSeg,
      id: `${templateSeg.id}-seg-${i + 1}`,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text,
      words: adjustedWords,
      lines: buildLinesFromWords(adjustedWords, maxWords),
      locked: false,
    });

    minCursor = Number((end + ONE_FRAME_SECONDS).toFixed(3));
  }

  return output;
}

/**
 * Smartly segment captions into balanced 4-5 word lines (default) without calling AI.
 * Protects manually edited / locked segments (`seg.locked === true`).
 */
export function segmentCaptionLines(
  segments: CaptionSegment[],
  partialSettings: Partial<CaptionLineSettings> = {}
): CaptionSegment[] {
  const settings: CaptionLineSettings = {
    ...DEFAULT_CAPTION_LINE_SETTINGS,
    ...partialSettings,
  };

  if (!segments.length) return [];

  const ordered = [...segments]
    .filter((s) => s.text.trim().length > 0)
    .sort((a, b) => (a.start !== b.start ? a.start - b.start : a.end - b.end));

  const result: CaptionSegment[] = [];
  let unlockedBuffer: CaptionSegment[] = [];
  let minStartBound = 0;

  const flushUnlocked = (nextLockedStart: number | null) => {
    if (!unlockedBuffer.length) return;
    const segmented = segmentUnlockedRun(unlockedBuffer, settings, minStartBound, nextLockedStart);
    result.push(...segmented);
    const last = result.at(-1);
    if (last) minStartBound = Number((last.end + ONE_FRAME_SECONDS).toFixed(3));
    unlockedBuffer = [];
  };

  for (const seg of ordered) {
    if (seg.locked) {
      flushUnlocked(seg.start);
      result.push(seg);
      minStartBound = Math.max(minStartBound, Number((seg.end + ONE_FRAME_SECONDS).toFixed(3)));
    } else {
      unlockedBuffer.push(seg);
    }
  }
  flushUnlocked(null);

  return result;
}
