import type { CaptionSegment } from "./types";
import { alignWordsToText } from "./merge";

export interface PostprocessValidation {
  validAll: boolean;
  invalidIds: string[];
  reasons: string[];
  segments: CaptionSegment[];
  revertedIds: string[];
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Verify output word count stays within +/-15% of input word count to block LLM summarization.
 */
export function isWordCountWithinTolerance(
  inputText: string,
  outputText: string,
  tolerance = 0.15
): boolean {
  const inWords = countWords(inputText);
  const outWords = countWords(outputText);
  if (inWords === 0) return outWords === 0;
  if (outWords === 0) return false;
  // Short segments (<= 6 words) can legitimately shift by 1-2 words during Devanagari/Urdu -> Roman Hinglish transliteration.
  if (inWords <= 6) {
    return Math.abs(outWords - inWords) <= 2;
  }
  const diffRatio = Math.abs(outWords - inWords) / inWords;
  return diffRatio <= tolerance;
}

/**
 * Strip markdown code fences and parse JSON array from an LLM completion.
 */
export function parsePostprocessJson(raw: string): Array<{ id: string; start: number; end: number; text: string }> {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const parsed = JSON.parse(trimmed);
  if (!Array.isArray(parsed)) {
    throw new Error("LLM output is not a JSON array");
  }
  return parsed.map((item) => ({
    id: String(item?.id ?? ""),
    start: Number(item?.start),
    end: Number(item?.end),
    text: String(item?.text ?? ""),
  }));
}

/**
 * Validate LLM output against input segments (same IDs, timestamps, and +/-15% word count).
 * Any segment failing validation falls back to its exact original text.
 */
export function validateAndMergePostprocess(
  inputSegments: CaptionSegment[],
  candidates: Array<{ id: string; start: number; end: number; text: string }>
): PostprocessValidation {
  const candidateById = new Map<string, { id: string; start: number; end: number; text: string }>();
  for (const cand of candidates) {
    if (cand.id && !candidateById.has(cand.id)) {
      candidateById.set(cand.id, cand);
    }
  }

  const invalidIds: string[] = [];
  const revertedIds: string[] = [];
  const reasons: string[] = [];

  if (candidates.length !== inputSegments.length) {
    reasons.push(`Segment count mismatch: expected ${inputSegments.length}, got ${candidates.length}`);
  }

  const segments: CaptionSegment[] = inputSegments.map((inputSeg, index) => {
    const positional = candidates[index];
    const cand = positional?.id === inputSeg.id ? positional : candidateById.get(inputSeg.id);

    if (!cand) {
      invalidIds.push(inputSeg.id);
      revertedIds.push(inputSeg.id);
      reasons.push(`Missing segment ID ${inputSeg.id}`);
      return { ...inputSeg };
    }

    if (
      !Number.isFinite(cand.start) ||
      !Number.isFinite(cand.end) ||
      Math.abs(cand.start - inputSeg.start) > 0.05 ||
      Math.abs(cand.end - inputSeg.end) > 0.05
    ) {
      invalidIds.push(inputSeg.id);
      revertedIds.push(inputSeg.id);
      reasons.push(`Timestamp altered for segment ${inputSeg.id}`);
      return { ...inputSeg };
    }

    const cleanedText = cand.text.trim();
    if (!isWordCountWithinTolerance(inputSeg.text, cleanedText, 0.15)) {
      const inWords = countWords(inputSeg.text);
      const outWords = countWords(cleanedText);
      invalidIds.push(inputSeg.id);
      revertedIds.push(inputSeg.id);
      reasons.push(
        `Word count out of +/-15% bounds for ${inputSeg.id}: input=${inWords}, output=${outWords}`
      );
      return { ...inputSeg };
    }

    return {
      ...inputSeg,
      text: cleanedText,
      words: alignWordsToText(cleanedText, inputSeg.start, inputSeg.end, inputSeg.words),
    };
  });

  return {
    validAll: invalidIds.length === 0 && candidates.length === inputSegments.length,
    invalidIds,
    reasons,
    segments,
    revertedIds,
  };
}
