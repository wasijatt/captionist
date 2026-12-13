"use client";

import { useMemo, useRef, useState } from "react";
import { Merge, Plus, Scissors, ZoomIn, ZoomOut } from "lucide-react";
import type { CaptionSegment } from "@/lib/captions/types";

interface CaptionTimelineProps {
  captions: CaptionSegment[];
  currentTime: number;
  duration: number;
  selectedId: string | null;
  pcmSamples?: Float32Array;
  onSeek: (time: number) => void;
  onSelectCaption: (id: string) => void;
  onAddSegment: () => void;
  onSplitSelected: () => void;
  onMergeSelected: () => void;
}

function formatRulerTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function CaptionTimeline({
  captions,
  currentTime,
  duration,
  selectedId,
  pcmSamples,
  onSeek,
  onSelectCaption,
  onAddSegment,
  onSplitSelected,
  onMergeSelected,
}: CaptionTimelineProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pxPerSec, setPxPerSec] = useState(44);

  const safeDuration = Math.max(
    10,
    duration,
    captions.reduce((max, c) => Math.max(max, c.end), 0)
  );
  const totalWidth = Math.max(600, Math.ceil(safeDuration * pxPerSec));

  const rulerTicks = useMemo(() => {
    const step = pxPerSec >= 70 ? 2 : pxPerSec >= 35 ? 5 : 10;
    const ticks: number[] = [];
    for (let t = 0; t <= safeDuration; t += step) {
      ticks.push(t);
    }
    return ticks;
  }, [pxPerSec, safeDuration]);

  const waveformBars = useMemo(() => {
    const barCount = Math.min(360, Math.max(80, Math.floor(totalWidth / 5)));
    if (!pcmSamples || !pcmSamples.length) {
      return Array.from({ length: barCount }, (_, i) => 0.18 + 0.12 * Math.sin(i * 0.7));
    }
    const blockSize = Math.max(1, Math.floor(pcmSamples.length / barCount));
    const bars: number[] = [];
    for (let b = 0; b < barCount; b++) {
      const start = b * blockSize;
      const end = Math.min(pcmSamples.length, start + blockSize);
      let peak = 0;
      for (let i = start; i < end; i += Math.max(1, Math.floor((end - start) / 16))) {
        const val = Math.abs(pcmSamples[i]);
        if (val > peak) peak = val;
      }
      bars.push(Math.min(1, Math.max(0.08, peak * 1.4)));
    }
    return bars;
  }, [pcmSamples, totalWidth]);

  const handleTrackClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, event.clientX - rect.left);
    onSeek(Math.min(safeDuration, x / pxPerSec));
  };

  return (
    <div className="panel flex flex-col overflow-hidden">
      {/* Timeline toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAddSegment}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700"
          >
            <Plus size={13} /> Add line
          </button>
          <button
            type="button"
            onClick={onSplitSelected}
            disabled={!selectedId}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 disabled:opacity-40 dark:border-slate-700"
          >
            <Scissors size={13} /> Split
          </button>
          <button
            type="button"
            onClick={onMergeSelected}
            disabled={!selectedId}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold hover:border-emerald-500 disabled:opacity-40 dark:border-slate-700"
          >
            <Merge size={13} /> Merge next
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Zoom out timeline"
            onClick={() => setPxPerSec((v) => Math.max(20, v - 10))}
            className="rounded border border-slate-200 p-1 dark:border-slate-700"
          >
            <ZoomOut size={13} />
          </button>
          <input
            type="range"
            min={20}
            max={120}
            step={4}
            value={pxPerSec}
            onChange={(e) => setPxPerSec(Number(e.target.value))}
            className="w-24 accent-emerald-500"
          />
          <button
            type="button"
            aria-label="Zoom in timeline"
            onClick={() => setPxPerSec((v) => Math.min(120, v + 10))}
            className="rounded border border-slate-200 p-1 dark:border-slate-700"
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      {/* Scrollable timeline tracks */}
      <div ref={scrollRef} className="relative overflow-x-auto bg-slate-50 dark:bg-zinc-950/70">
        <div
          onClick={handleTrackClick}
          style={{ width: `${totalWidth}px` }}
          className="relative cursor-pointer select-none px-0 py-2"
        >
          {/* Ruler */}
          <div className="relative h-5 border-b border-slate-200 text-[10px] font-mono text-slate-400 dark:border-slate-800">
            {rulerTicks.map((t) => (
              <span
                key={t}
                style={{ left: `${t * pxPerSec}px` }}
                className="absolute top-0 border-l border-slate-300 pl-1 dark:border-slate-700"
              >
                {formatRulerTime(t)}
              </span>
            ))}
          </div>

          {/* Captions track */}
          <div className="relative mt-2 h-10 rounded bg-slate-200/50 dark:bg-zinc-900/80">
            {captions.map((cap) => {
              const left = cap.start * pxPerSec;
              const width = Math.max(18, (cap.end - cap.start) * pxPerSec);
              const isSelected = cap.id === selectedId;
              const isActive = currentTime >= cap.start && currentTime <= cap.end;
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCaption(cap.id);
                    onSeek(cap.start);
                  }}
                  style={{ left: `${left}px`, width: `${width}px` }}
                  title={cap.text}
                  className={`absolute top-1 bottom-1 truncate rounded border px-1.5 text-left text-[11px] font-medium transition-colors ${
                    isSelected || isActive
                      ? "border-emerald-500 bg-emerald-500/25 text-emerald-950 dark:text-emerald-100"
                      : "border-amber-500/50 bg-amber-300/35 text-slate-800 dark:bg-amber-400/20 dark:text-amber-100"
                  }`}
                >
                  {cap.text}
                </button>
              );
            })}
          </div>

          {/* Audio waveform track */}
          <div className="relative mt-2 flex h-10 items-center gap-[2px] overflow-hidden rounded bg-slate-200/40 px-0.5 dark:bg-zinc-900/60">
            {waveformBars.map((amp, i) => (
              <div
                key={i}
                style={{ height: `${Math.round(amp * 100)}%` }}
                className="flex-1 rounded-full bg-emerald-500/65"
              />
            ))}
          </div>

          {/* Playhead */}
          <div
            style={{ left: `${Math.min(totalWidth - 2, currentTime * pxPerSec)}px` }}
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]"
          >
            <div className=" -ml-[5px] h-2.5 w-2.5 rotate-45 bg-emerald-500" />
          </div>
        </div>
      </div>
    </div>
  );
}
