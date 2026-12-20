"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Lock, RotateCcw, Scissors } from "lucide-react";
import {
  type CaptionLineSettings,
  DEFAULT_CAPTION_LINE_SETTINGS,
} from "@/lib/captions/types";
import Toggle from "./Toggle";

const STORAGE_PREFIX = "captionist_line_settings_v1:";

export function loadCaptionLineSettings(projectKey: string): CaptionLineSettings {
  if (typeof window === "undefined") return { ...DEFAULT_CAPTION_LINE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${projectKey}`);
    if (!raw) return { ...DEFAULT_CAPTION_LINE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CaptionLineSettings>;
    return {
      wordsPerLine: clampInt(parsed.wordsPerLine, 1, 12, DEFAULT_CAPTION_LINE_SETTINGS.wordsPerLine),
      maxCharsPerLine: clampInt(parsed.maxCharsPerLine, 16, 84, DEFAULT_CAPTION_LINE_SETTINGS.maxCharsPerLine),
      maxDurationSeconds: clampFloat(parsed.maxDurationSeconds, 1.0, 8.0, DEFAULT_CAPTION_LINE_SETTINGS.maxDurationSeconds),
      minDurationSeconds: clampFloat(parsed.minDurationSeconds, 0.3, 2.5, DEFAULT_CAPTION_LINE_SETTINGS.minDurationSeconds),
      breakAtPauses: typeof parsed.breakAtPauses === "boolean" ? parsed.breakAtPauses : DEFAULT_CAPTION_LINE_SETTINGS.breakAtPauses,
      pauseThresholdMs: clampInt(parsed.pauseThresholdMs, 150, 1200, DEFAULT_CAPTION_LINE_SETTINGS.pauseThresholdMs),
      breakAtPunctuation: typeof parsed.breakAtPunctuation === "boolean" ? parsed.breakAtPunctuation : DEFAULT_CAPTION_LINE_SETTINGS.breakAtPunctuation,
      balanceLines: typeof parsed.balanceLines === "boolean" ? parsed.balanceLines : DEFAULT_CAPTION_LINE_SETTINGS.balanceLines,
    };
  } catch {
    return { ...DEFAULT_CAPTION_LINE_SETTINGS };
  }
}

export function saveCaptionLineSettings(projectKey: string, settings: CaptionLineSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${projectKey}`, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" && Number.isFinite(val) ? Math.round(val) : fallback;
  return Math.max(min, Math.min(max, n));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === "number" && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, Number(n.toFixed(2))));
}

interface CaptionLinesPanelProps {
  settings: CaptionLineSettings;
  lockedCount: number;
  hasCaptions: boolean;
  onChange: (next: CaptionLineSettings) => void;
  onResplit: () => void;
}

export default function CaptionLinesPanel({
  settings,
  lockedCount,
  hasCaptions,
  onChange,
  onResplit,
}: CaptionLinesPanelProps) {
  const [open, setOpen] = useState(false);

  const patch = (partial: Partial<CaptionLineSettings>) => {
    onChange({ ...settings, ...partial });
  };

  return (
    <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
      <div className="flex items-center justify-between gap-2 px-2.5 py-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="flex items-center gap-1.5 text-left text-xs font-semibold text-slate-800"
        >
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>Caption lines</span>
          <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
            max {settings.wordsPerLine}w
          </span>
          {lockedCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
              title="Edited lines are locked and will not be changed by re-splitting"
            >
              <Lock size={9} /> {lockedCount}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => patch({ wordsPerLine: 4 })}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              settings.wordsPerLine === 4
                ? "border-emerald-600 bg-emerald-600 text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-emerald-500"
            }`}
            title="Set target to 4 words per line"
          >
            Target 4
          </button>
          <button
            type="button"
            disabled={!hasCaptions}
            onClick={onResplit}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-800 hover:border-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            title="Re-split all unlocked caption lines using current rules"
          >
            <Scissors size={11} /> Re-split captions
          </button>
        </div>
      </div>

      {open && (
        <div className="space-y-2.5 border-t border-slate-200 px-2.5 py-2.5 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>Words per line</span>
                <span className="font-mono text-slate-500">{settings.wordsPerLine}</span>
              </div>
              <input
                type="range"
                min={1}
                max={12}
                step={1}
                value={settings.wordsPerLine}
                onChange={(e) => patch({ wordsPerLine: Number(e.target.value) })}
                className="w-full accent-emerald-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>Max chars / line</span>
                <span className="font-mono text-slate-500">{settings.maxCharsPerLine}</span>
              </div>
              <input
                type="range"
                min={16}
                max={84}
                step={2}
                value={settings.maxCharsPerLine}
                onChange={(e) => patch({ maxCharsPerLine: Number(e.target.value) })}
                className="w-full accent-emerald-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>Min duration (s)</span>
                <span className="font-mono text-slate-500">{settings.minDurationSeconds.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={2.5}
                step={0.1}
                value={settings.minDurationSeconds}
                onChange={(e) => patch({ minDurationSeconds: Number(e.target.value) })}
                className="w-full accent-emerald-700"
              />
            </label>

            <label className="block">
              <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-700">
                <span>Max duration (s)</span>
                <span className="font-mono text-slate-500">{settings.maxDurationSeconds.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={1.0}
                max={8.0}
                step={0.2}
                value={settings.maxDurationSeconds}
                onChange={(e) => patch({ maxDurationSeconds: Number(e.target.value) })}
                className="w-full accent-emerald-700"
              />
            </label>
          </div>

          <div className="space-y-1.5 border-t border-slate-200/80 pt-2">
            <Toggle
              checked={settings.breakAtPauses}
              onChange={(checked) => patch({ breakAtPauses: checked })}
              label="Break at pauses"
              helperText={`Split when gap exceeds ${settings.pauseThresholdMs} ms`}
            />
            {settings.breakAtPauses && (
              <div className="flex items-center gap-2 pl-1">
                <span className="text-[11px] text-slate-600">Pause threshold</span>
                <input
                  type="range"
                  min={150}
                  max={1200}
                  step={50}
                  value={settings.pauseThresholdMs}
                  onChange={(e) => patch({ pauseThresholdMs: Number(e.target.value) })}
                  className="flex-1 accent-emerald-700"
                />
                <span className="w-12 text-right font-mono text-[11px] text-slate-600">
                  {settings.pauseThresholdMs}ms
                </span>
              </div>
            )}
            <Toggle
              checked={settings.breakAtPunctuation}
              onChange={(checked) => patch({ breakAtPunctuation: checked })}
              label="Break at punctuation"
              helperText="Prefer breaking at . ? ! , ; :"
            />
            <Toggle
              checked={settings.balanceLines}
              onChange={(checked) => patch({ balanceLines: checked })}
              label="Balance lines"
              helperText="Avoid 1-word orphan endings (e.g. 11 words → 4+4+3)"
            />
          </div>

          <div className="flex items-center justify-between border-t border-slate-200/80 pt-2">
            <button
              type="button"
              onClick={() => onChange({ ...DEFAULT_CAPTION_LINE_SETTINGS })}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
            >
              <RotateCcw size={11} /> Reset defaults
            </button>
            <span className="text-[10px] text-slate-500">
              Saved per project • Locked lines stay unchanged
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
