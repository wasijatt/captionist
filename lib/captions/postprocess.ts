import type { CaptionSegment } from "./types";
import { alignWordsToText } from "./merge";
import { applyConsonantValidatorToText, type WordPair } from "./lexicon";
import { isCharacterChangeWithinLimit } from "./quality";
import { isLatinScriptOnly } from "./transliteration";

const NON_LATIN_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u097F]/u;

/** Devanagari or Nastaliq rewritten into Latin is a script change, not a wording rewrite. */
export function isScriptConversion(inputText: string, outputText: string): boolean {
  return NON_LATIN_SCRIPT.test(inputText) && isLatinScriptOnly(outputText);
}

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
  const diffRatio = Math.abs(outWords - inWords) / inWords;
  return diffRatio <= tolerance;
}

export interface ParsedPostprocessCandidate {
  id: string;
  start: number;
  end: number;
  text: string;
  pairs?: WordPair[];
}

/**
 * Strip markdown code fences and parse JSON array from an LLM completion.
 */
export function parsePostprocessJson(raw: string): ParsedPostprocessCandidate[] {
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
    pairs: Array.isArray(item?.pairs)
      ? item.pairs
          .filter((p: unknown): p is { u?: unknown; r?: unknown } => Boolean(p && typeof p === "object"))
          .map((p: { u?: unknown; r?: unknown }) => ({ u: String(p.u ?? ""), r: String(p.r ?? "") }))
      : undefined,
  }));
}

/**
 * Validate LLM output against input segments (same IDs, timestamps, and +/-15% word count).
 * Any segment failing validation falls back to its exact original text.
 */
export function validateAndMergePostprocess(
  inputSegments: CaptionSegment[],
  candidates: ParsedPostprocessCandidate[]
): PostprocessValidation {
  const candidateById = new Map<string, ParsedPostprocessCandidate>();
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

    const cleanedRaw = cand.text.trim();
    const { text: cleanedText } = applyConsonantValidatorToText(cleanedRaw, cand.pairs);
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

    if (!isScriptConversion(inputSeg.text, cleanedText) && !isCharacterChangeWithinLimit(inputSeg.text, cleanedText, 0.25)) {
      invalidIds.push(inputSeg.id);
      revertedIds.push(inputSeg.id);
      reasons.push(`Character change exceeds 25% for segment ${inputSeg.id}`);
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
