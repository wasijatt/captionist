export interface TimeInterval {
  start: number;
  end: number;
}

export interface SpeechRegion extends TimeInterval {
  rms: number;
}

export interface ChunkPlan {
  index: number;
  start: number;
  end: number;
  splitReason: "silence" | "energy-valley" | "end";
}

/**
 * Parse FFmpeg `silencedetect` stderr lines into closed silence intervals.
 */
export function parseSilenceDetectLogs(logs: string[], totalDuration = 0): TimeInterval[] {
  const silences: TimeInterval[] = [];
  let openStart: number | null = null;

  for (const line of logs) {
    const startMatch = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line);
    if (startMatch) {
      openStart = Number(startMatch[1]);
      continue;
    }
    const endMatch = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line);
    if (endMatch) {
      const end = Number(endMatch[1]);
      const start = openStart ?? Math.max(0, end - 0.35);
      if (end > start) silences.push({ start, end });
      openStart = null;
    }
  }

  if (openStart !== null && totalDuration > openStart) {
    silences.push({ start: openStart, end: totalDuration });
  }
  return silences;
}

/**
 * Detect speech regions from normalized mono PCM samples using adaptive RMS energy VAD.
 */
export function detectSpeechRegions(
  samples: Float32Array,
  sampleRate: number,
  options: {
    frameSeconds?: number;
    minSpeechDuration?: number;
    bridgeGapSeconds?: number;
    padSeconds?: number;
  } = {}
): SpeechRegion[] {
  if (!samples.length || sampleRate <= 0) return [];
  const frameSeconds = options.frameSeconds ?? 0.02;
  const minSpeechDuration = options.minSpeechDuration ?? 0.25;
  const bridgeGapSeconds = options.bridgeGapSeconds ?? 0.35;
  const padSeconds = options.padSeconds ?? 0.1;

  const frameSize = Math.max(1, Math.floor(sampleRate * frameSeconds));
  const frameRms: number[] = [];
  for (let offset = 0; offset < samples.length; offset += frameSize) {
    const end = Math.min(samples.length, offset + frameSize);
    let sumSq = 0;
    for (let i = offset; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    frameRms.push(Math.sqrt(sumSq / (end - offset)));
  }

  const nonZero = frameRms.filter((v) => v > 1e-6).sort((a, b) => a - b);
  if (!nonZero.length) return [];

  // Estimate noise floor from lower 15th percentile so loud speech doesn't skew threshold,
  // while capping floor contribution so clean studio speech isn't missed.
  const noiseFloor = nonZero[Math.floor(nonZero.length * 0.15)] ?? 0;
  const peakRms = nonZero[nonZero.length - 1] ?? 0;
  if (peakRms < 0.008) return [];

  const threshold = Math.max(0.012, Math.min(0.08, Math.max(noiseFloor * 2.6, peakRms * 0.08)));

  const rawRegions: SpeechRegion[] = [];
  let activeStartFrame: number | null = null;
  let rmsSum = 0;
  let rmsCount = 0;

  for (let i = 0; i < frameRms.length; i++) {
    const isSpeech = frameRms[i] >= threshold;
    if (isSpeech) {
      if (activeStartFrame === null) {
        activeStartFrame = i;
        rmsSum = 0;
        rmsCount = 0;
      }
      rmsSum += frameRms[i];
      rmsCount += 1;
    } else if (activeStartFrame !== null) {
      rawRegions.push({
        start: activeStartFrame * frameSeconds,
        end: i * frameSeconds,
        rms: rmsSum / Math.max(1, rmsCount),
      });
      activeStartFrame = null;
    }
  }

  const totalDuration = samples.length / sampleRate;
  if (activeStartFrame !== null) {
    rawRegions.push({
      start: activeStartFrame * frameSeconds,
      end: totalDuration,
      rms: rmsSum / Math.max(1, rmsCount),
    });
  }

  // Bridge brief intra-sentence pauses before filtering short micro-bursts.
  const bridged: SpeechRegion[] = [];
  for (const region of rawRegions) {
    const prev = bridged.at(-1);
    if (prev && region.start - prev.end <= bridgeGapSeconds) {
      const prevDur = prev.end - prev.start;
      const curDur = region.end - region.start;
      prev.end = region.end;
      prev.rms = (prev.rms * prevDur + region.rms * curDur) / Math.max(0.001, prevDur + curDur);
    } else {
      bridged.push({ ...region });
    }
  }

  return bridged
    .filter((region) => region.end - region.start >= minSpeechDuration)
    .map((region) => ({
      start: Math.max(0, Number((region.start - padSeconds).toFixed(3))),
      end: Math.min(totalDuration, Number((region.end + padSeconds).toFixed(3))),
      rms: Number(region.rms.toFixed(4)),
    }));
}

/**
 * Find the lowest-energy timestamp inside [searchStart, searchEnd] when no full silence interval exists.
 */
function findLowestEnergyPoint(
  samples: Float32Array,
  sampleRate: number,
  searchStart: number,
  searchEnd: number
): number {
  const winSamples = Math.max(1, Math.floor(sampleRate * 0.2));
  const stepSamples = Math.max(1, Math.floor(sampleRate * 0.05));
  const startIdx = Math.max(0, Math.floor(searchStart * sampleRate));
  const endIdx = Math.min(samples.length - winSamples, Math.floor(searchEnd * sampleRate));
  if (endIdx <= startIdx) return (searchStart + searchEnd) / 2;

  let bestIdx = startIdx;
  let bestEnergy = Number.POSITIVE_INFINITY;
  for (let idx = startIdx; idx <= endIdx; idx += stepSamples) {
    let sumSq = 0;
    for (let j = 0; j < winSamples; j++) {
      const s = samples[idx + j];
      sumSq += s * s;
    }
    if (sumSq < bestEnergy) {
      bestEnergy = sumSq;
      bestIdx = idx;
    }
  }
  return (bestIdx + winSamples / 2) / sampleRate;
}

/**
 * Plan 15-25s audio chunks split on silence points (or lowest-energy valleys) with 2-3s overlap.
 */
export function planSilenceChunks(
  totalDuration: number,
  silences: TimeInterval[],
  samples?: Float32Array,
  sampleRate?: number,
  options: {
    minDuration?: number;
    targetDuration?: number;
    maxDuration?: number;
    overlap?: number;
  } = {}
): ChunkPlan[] {
  const safeDuration = Math.max(0.5, totalDuration);
  const minDuration = options.minDuration ?? 15;
  const targetDuration = options.targetDuration ?? 20;
  const maxDuration = options.maxDuration ?? 25;
  const overlap = options.overlap ?? 2.5;

  if (safeDuration <= maxDuration) {
    return [{ index: 0, start: 0, end: Number(safeDuration.toFixed(3)), splitReason: "end" }];
  }

  const plans: ChunkPlan[] = [];
  let cursor = 0;
  let index = 0;

  while (cursor < safeDuration - 0.5) {
    if (safeDuration - cursor <= maxDuration) {
      plans.push({
        index,
        start: Number(cursor.toFixed(3)),
        end: Number(safeDuration.toFixed(3)),
        splitReason: "end",
      });
      break;
    }

    const winStart = cursor + minDuration;
    const winEnd = Math.min(safeDuration, cursor + maxDuration);
    const ideal = cursor + targetDuration;

    const candidates = silences
      .map((s) => {
        const overlapStart = Math.max(s.start, winStart);
        const overlapEnd = Math.min(s.end, winEnd);
        if (overlapEnd <= overlapStart) return null;
        return (overlapStart + overlapEnd) / 2;
      })
      .filter((mid): mid is number => mid !== null);

    let splitAt: number;
    let splitReason: ChunkPlan["splitReason"];
    if (candidates.length > 0) {
      splitAt = candidates.reduce((best, cur) =>
        Math.abs(cur - ideal) < Math.abs(best - ideal) ? cur : best
      );
      splitReason = "silence";
    } else if (samples && sampleRate && sampleRate > 0) {
      splitAt = findLowestEnergyPoint(samples, sampleRate, winStart, winEnd);
      splitReason = "energy-valley";
    } else {
      splitAt = Math.min(winEnd, ideal);
      splitReason = "energy-valley";
    }

    const chunkEnd = Math.min(safeDuration, Math.max(cursor + minDuration, splitAt));
    plans.push({
      index,
      start: Number(cursor.toFixed(3)),
      end: Number(chunkEnd.toFixed(3)),
      splitReason,
    });

    if (chunkEnd >= safeDuration - 0.5) break;
    const nextCursor = Math.max(cursor + 1, chunkEnd - overlap);
    cursor = nextCursor;
    index += 1;
  }

  return plans;
}
