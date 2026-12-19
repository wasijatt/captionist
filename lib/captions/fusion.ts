import type { CaptionSegment } from "./types";

export interface HypothesisAlternative {
  text: string;
  score: number;
  source: string;
}

export function editDistanceWords(a: string[], b: string[]): number {
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

export function fuseHypotheses(hypotheses: CaptionSegment[][]): CaptionSegment[] {
  if (!hypotheses.length) return [];
  const primary = hypotheses[0];
  return primary.map((segment, segmentIndex) => {
    const candidates = hypotheses.map((h) => h[segmentIndex]).filter(Boolean);
    const textCandidates = candidates.map((c) => c.text.trim()).filter(Boolean);
    if (!textCandidates.length) return segment;
    const counts = new Map<string, number>();
    for (const text of textCandidates) counts.set(text, (counts.get(text) ?? 0) + 1);
    const winner = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? segment.text;
    const winnerDistance = textCandidates.filter((text) => text !== winner).reduce((sum, text) => sum + editDistanceWords(text.split(/\s+/), winner.split(/\s+/)), 0);
    const uncertain = textCandidates.length > 1 && (winnerDistance > 0 || candidates.some((c) => (c.confidence ?? 0.75) < 0.55));
    return {
      ...segment,
      text: winner,
      confidence: Number((candidates.reduce((sum, c) => sum + (c.confidence ?? 0.75), 0) / candidates.length).toFixed(3)),
      needsReview: segment.needsReview || uncertain,
      reviewReason: uncertain ? "Hypotheses disagree or confidence is low" : segment.reviewReason,
    };
  });
}

export function detectRepeatedNgrams(text: string, size = 3, threshold = 3): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{N}'-]+/gu) ?? [];
  if (words.length < size * threshold) return false;
  const seen = new Map<string, number>();
  for (let i = 0; i <= words.length - size; i++) {
    const ngram = words.slice(i, i + size).join(" ");
    seen.set(ngram, (seen.get(ngram) ?? 0) + 1);
    if ((seen.get(ngram) ?? 0) >= threshold) return true;
  }
  return false;
}

export function filterHallucinatedSegments(segments: CaptionSegment[], speechIntervals: Array<{ start: number; end: number }> = []): CaptionSegment[] {
  const phantom = /^(?:thanks for watching|thank you for watching|subscribe|like and subscribe|see you in the next one)[.!\s]*$/i;
  return segments.filter((segment) => {
    if (detectRepeatedNgrams(segment.text)) return false;
    if (phantom.test(segment.text.trim())) return false;
    if (speechIntervals.length > 0) {
      const overlap = speechIntervals.some((region) => segment.end >= region.start && segment.start <= region.end);
      if (!overlap) return false;
    }
    return true;
  });
}
