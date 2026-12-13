import type { CaptionSegment } from "./types";
import type { SpeechRegion, TimeInterval } from "./vad";

export interface CoverageFlag {
  kind: "uncovered-speech" | "low-wps" | "high-wps" | "low-confidence";
  start: number;
  end: number;
  segmentId?: string;
  reason: string;
}

export interface CoverageReport {
  totalSpeechSeconds: number;
  coveredSpeechSeconds: number;
  coverageRatio: number;
  uncoveredRegions: TimeInterval[];
  flags: CoverageFlag[];
}

const MIN_UNCOVERED_GAP_SECONDS = 0.8;
const BOUNDARY_TOLERANCE_SECONDS = 0.25;

/**
 * Subtract covered intervals from a target speech interval to find missing speech gaps.
 */
function subtractIntervals(target: TimeInterval, covered: TimeInterval[]): TimeInterval[] {
  let remaining: TimeInterval[] = [{ start: target.start, end: target.end }];

  for (const cov of covered) {
    const covStart = cov.start - BOUNDARY_TOLERANCE_SECONDS;
    const covEnd = cov.end + BOUNDARY_TOLERANCE_SECONDS;
    const next: TimeInterval[] = [];
    for (const seg of remaining) {
      if (covEnd <= seg.start || covStart >= seg.end) {
        next.push(seg);
        continue;
      }
      if (covStart > seg.start) next.push({ start: seg.start, end: covStart });
      if (covEnd < seg.end) next.push({ start: covEnd, end: seg.end });
    }
    remaining = next;
  }

  return remaining.filter((gap) => gap.end - gap.start >= MIN_UNCOVERED_GAP_SECONDS);
}

/**
 * Evaluate transcript coverage against VAD speech regions and detect abnormal WPS or low-confidence segments.
 */
export function analyzeSpeechCoverage(
  speechRegions: SpeechRegion[],
  segments: CaptionSegment[],
  options: {
    minWps?: number;
    maxWps?: number;
    minConfidence?: number;
  } = {}
): CoverageReport {
  const minWps = options.minWps ?? 0.7;
  const maxWps = options.maxWps ?? 6.5;
  const minConfidence = options.minConfidence ?? 0.55;

  const nonEmptySegments = segments.filter((s) => s.text.trim().length > 0 && s.end > s.start);
  const coveredIntervals: TimeInterval[] = nonEmptySegments.map((s) => ({ start: s.start, end: s.end }));

  let totalSpeechSeconds = 0;
  let uncoveredSpeechSeconds = 0;
  const uncoveredRegions: TimeInterval[] = [];
  const flags: CoverageFlag[] = [];

  for (const region of speechRegions) {
    const regionDur = Math.max(0, region.end - region.start);
    totalSpeechSeconds += regionDur;
    const gaps = subtractIntervals(region, coveredIntervals);
    for (const gap of gaps) {
      uncoveredSpeechSeconds += gap.end - gap.start;
      uncoveredRegions.push({
        start: Number(gap.start.toFixed(3)),
        end: Number(gap.end.toFixed(3)),
      });
      flags.push({
        kind: "uncovered-speech",
        start: Number(gap.start.toFixed(3)),
        end: Number(gap.end.toFixed(3)),
        reason: `Speech detected (${gap.start.toFixed(1)}s-${gap.end.toFixed(1)}s) with no transcript text`,
      });
    }
  }

  for (const seg of nonEmptySegments) {
    const duration = Math.max(0.25, seg.end - seg.start);
    const words = seg.text.trim().split(/\s+/).filter(Boolean).length;
    const wps = words / duration;

    if (duration >= 2.0 && wps < minWps) {
      flags.push({
        kind: "low-wps",
        start: seg.start,
        end: seg.end,
        segmentId: seg.id,
        reason: `Abnormally low speech rate (${wps.toFixed(2)} wps over ${duration.toFixed(1)}s)`,
      });
    } else if (words >= 4 && wps > maxWps) {
      flags.push({
        kind: "high-wps",
        start: seg.start,
        end: seg.end,
        segmentId: seg.id,
        reason: `Abnormally high speech rate (${wps.toFixed(2)} wps over ${duration.toFixed(1)}s)`,
      });
    }

    if (
      (typeof seg.confidence === "number" && seg.confidence < minConfidence) ||
      (typeof seg.noSpeechProb === "number" && seg.noSpeechProb > 0.6)
    ) {
      flags.push({
        kind: "low-confidence",
        start: seg.start,
        end: seg.end,
        segmentId: seg.id,
        reason: `Low Whisper confidence (${Math.round((seg.confidence ?? 0.4) * 100)}%)`,
      });
    }
  }

  const coveredSpeechSeconds = Math.max(0, totalSpeechSeconds - uncoveredSpeechSeconds);
  const coverageRatio = totalSpeechSeconds > 0 ? coveredSpeechSeconds / totalSpeechSeconds : 1;

  return {
    totalSpeechSeconds: Number(totalSpeechSeconds.toFixed(3)),
    coveredSpeechSeconds: Number(coveredSpeechSeconds.toFixed(3)),
    coverageRatio: Number(coverageRatio.toFixed(4)),
    uncoveredRegions,
    flags,
  };
}

/**
 * Mark segments with `needsReview` / `reviewReason` from a coverage report,
 * and insert review placeholders for any speech gaps still missing text after retries.
 */
export function annotateCoverageIssues(
  segments: CaptionSegment[],
  report: CoverageReport
): CaptionSegment[] {
  const flagsById = new Map<string, string[]>();
  for (const flag of report.flags) {
    if (!flag.segmentId) continue;
    const list = flagsById.get(flag.segmentId) ?? [];
    list.push(flag.reason);
    flagsById.set(flag.segmentId, list);
  }

  const annotated: CaptionSegment[] = segments.map((seg) => {
    const reasons = flagsById.get(seg.id);
    if (!reasons?.length) return seg;
    return {
      ...seg,
      needsReview: true,
      reviewReason: reasons.join("; "),
    };
  });

  for (let i = 0; i < report.uncoveredRegions.length; i++) {
    const gap = report.uncoveredRegions[i];
    annotated.push({
      id: `gap-${gap.start.toFixed(2)}-${i}`,
      start: gap.start,
      end: gap.end,
      text: "[Unclear speech — needs review]",
      confidence: 0,
      needsReview: true,
      reviewReason: `Audio speech detected (${gap.start.toFixed(1)}s–${gap.end.toFixed(1)}s) could not be transcribed`,
    });
  }

  return annotated.sort((a, b) => a.start - b.start);
}

/**
 * Integrate re-transcribed recovery segments into existing segments without deleting valid words.
 */
export function applyRecoverySegments(
  existing: CaptionSegment[],
  recovered: CaptionSegment[],
  window: TimeInterval,
  targetSegmentId?: string
): CaptionSegment[] {
  const usable = recovered.filter((s) => s.text.trim().length > 0 && s.end > s.start);
  if (!usable.length) return existing;

  if (targetSegmentId) {
    const target = existing.find((s) => s.id === targetSegmentId);
    if (!target) return [...existing, ...usable].sort((a, b) => a.start - b.start);

    const targetWords = target.text.trim().split(/\s+/).filter(Boolean).length;
    const recoveredWords = usable.reduce((sum, s) => sum + s.text.trim().split(/\s+/).filter(Boolean).length, 0);
    const targetConf = target.confidence ?? 0.5;
    const recoveredConf =
      usable.reduce((sum, s) => sum + (s.confidence ?? 0.6), 0) / usable.length;

    // Replace only if recovery clearly improves word count or confidence; never replace with worse/empty output.
    if (recoveredWords > targetWords || (recoveredWords >= targetWords && recoveredConf > targetConf + 0.05)) {
      return [...existing.filter((s) => s.id !== targetSegmentId), ...usable].sort((a, b) => a.start - b.start);
    }
    return existing;
  }

  // Uncovered speech gap: keep only recovery segments that actually fall inside the gap and don't duplicate existing text.
  const additions = usable.filter((cand) => {
    const overlapsWindow = cand.end > window.start && cand.start < window.end;
    if (!overlapsWindow) return false;
    const overlappingExisting = existing.some(
      (ex) => Math.min(ex.end, cand.end) - Math.max(ex.start, cand.start) > 0.3 &&
        ex.text.trim().toLowerCase() === cand.text.trim().toLowerCase()
    );
    return !overlappingExisting;
  });

  return [...existing, ...additions].sort((a, b) => a.start - b.start);
}
