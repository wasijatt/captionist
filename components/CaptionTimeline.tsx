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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAddSegment}
            className="wraith-secondary-btn inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1 font-semibold hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            <Plus size={13} /> Add line
          </button>
          <button
            type="button"
            onClick={onSplitSelected}
            disabled={!selectedId}
            className="wraith-secondary-btn inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1 font-semibold disabled:opacity-40"
          >
            <Scissors size={13} /> Split
          </button>
          <button
            type="button"
            onClick={onMergeSelected}
            disabled={!selectedId}
            className="wraith-secondary-btn inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1 font-semibold disabled:opacity-40"
          >
            <Merge size={13} /> Merge next
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Zoom out timeline"
            onClick={() => setPxPerSec((v) => Math.max(20, v - 10))}
            className="wraith-secondary-btn rounded-[8px] p-1"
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
            className="w-24"
          />
          <button
            type="button"
            aria-label="Zoom in timeline"
            onClick={() => setPxPerSec((v) => Math.min(120, v + 10))}
            className="wraith-secondary-btn rounded-[8px] p-1"
          >
            <ZoomIn size={13} />
          </button>
        </div>
      </div>

      {/* Scrollable timeline tracks */}
      <div ref={scrollRef} className="relative overflow-x-auto bg-[var(--surface-2)]">
        <div
          onClick={handleTrackClick}
          style={{ width: `${totalWidth}px` }}
          className="relative cursor-pointer select-none px-0 py-2"
        >
          {/* Ruler */}
          <div className="relative h-5 border-b border-[var(--border)] text-[10px] font-mono text-[var(--olive)]">
            {rulerTicks.map((t) => (
              <span
                key={t}
                style={{ left: `${t * pxPerSec}px` }}
                className="absolute top-0 border-l border-[var(--border-strong)] pl-1"
              >
                {formatRulerTime(t)}
              </span>
            ))}
          </div>

          {/* Captions track */}
          <div className="relative mt-2 h-10 rounded-[10px] bg-[var(--bg)]/70">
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
                  className={`absolute top-1 bottom-1 truncate rounded-[8px] border px-2 text-left text-[11px] font-medium ${
                    isSelected || isActive
                      ? "border-[var(--primary)] bg-[var(--accent-soft)] text-[var(--text)]"
                      : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--primary)]"
                  }`}
                >
                  {cap.text}
                </button>
              );
            })}
          </div>

          {/* Audio waveform track */}
          <div className="relative mt-2 flex h-9 items-center gap-[2px] overflow-hidden rounded-[10px] bg-[var(--bg)]/60 px-0.5">
            {waveformBars.map((amp, i) => (
              <div
                key={i}
                style={{ height: `${Math.round(amp * 100)}%` }}
                className="flex-1 rounded-full bg-[var(--primary)]/55"
              />
            ))}
          </div>

          {/* Playhead */}
          <div
            style={{ left: `${Math.min(totalWidth - 2, currentTime * pxPerSec)}px` }}
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] bg-[var(--primary)] shadow-[0_0_8px_rgba(4,124,88,0.55)]"
          >
            <div className="-ml-[5px] h-2.5 w-2.5 rotate-45 bg-[var(--primary)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
