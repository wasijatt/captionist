"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Clipboard, Copy, RotateCcw } from "lucide-react";
import {
  AnimationConfig,
  AnimationSyncMode,
  DEFAULT_ANIMATION_CONFIG,
  EASING_PRESET_BEZIERS,
  EasingPreset,
  evaluateEasing,
  evaluateTierMotion,
  GlowPulseMode,
  SMOOTHNESS_PRESETS,
  SmoothnessPreset,
  TierAnimationConfig,
  TierEntranceType,
  TierExitType,
} from "@/lib/templates/animation";
import Toggle from "./Toggle";

interface AnimationControlsPanelProps {
  config: AnimationConfig;
  animationEnabled: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onChange: (next: AnimationConfig) => void;
}

const ENTRANCE_OPTIONS: TierEntranceType[] = [
  "none",
  "fade",
  "rise",
  "drop",
  "slide-left",
  "slide-right",
  "pop",
  "blur-in",
  "typewriter",
  "letter-by-letter",
  "word-by-word",
];

const EXIT_OPTIONS: TierExitType[] = ["none", "fade", "sink", "scale-out"];

const EASING_OPTIONS: EasingPreset[] = [
  "linear",
  "ease-out",
  "ease-in-out",
  "snappy",
  "overshoot",
  "spring",
  "custom",
];

function NumericControl({
  label,
  value,
  defaultValue,
  min,
  max,
  step,
  unit = "",
  tooltip,
  onChange,
}: {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  tooltip: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-1" title={tooltip}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--muted)]">{label}</span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              if (Number.isFinite(parsed)) onChange(Math.max(min, Math.min(max, parsed)));
            }}
            aria-label={label}
            className="w-16 rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-right font-mono text-[11px]"
          />
          {unit && <span className="text-[10px] text-[var(--muted)]">{unit}</span>}
          <button
            type="button"
            title={`Reset ${label}`}
            aria-label={`Reset ${label}`}
            onClick={() => onChange(defaultValue)}
            className="rounded p-0.5 text-[var(--muted)] hover:text-[var(--primary)]"
          >
            <RotateCcw size={11} />
          </button>
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </div>
  );
}

function CollapsibleSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wider text-[var(--text)]"
      >
        <span>{title}</span>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {open && <div className="space-y-2.5 border-t border-[var(--border)] p-3">{children}</div>}
    </div>
  );
}

export default function AnimationControlsPanel({
  config,
  animationEnabled,
  onToggleEnabled,
  onChange,
}: AnimationControlsPanelProps) {
  const [loopMs, setLoopMs] = useState(0);
  const [activeTier, setActiveTier] = useState<"kicker" | "hero" | "tail">("hero");
  const [draggingHandle, setDraggingHandle] = useState<1 | 2 | null>(null);
  const [copiedNote, setCopiedNote] = useState("");
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!animationEnabled) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setLoopMs((now - start) % 2400);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [animationEnabled]);

  const patch = (partial: Partial<AnimationConfig>) => onChange({ ...config, ...partial });

  const patchTier = (
    tierKey: "kicker" | "hero" | "tail",
    partial: Partial<TierAnimationConfig>
  ) => {
    onChange({
      ...config,
      [tierKey]: { ...config[tierKey], ...partial },
    });
  };

  const applySmoothness = (preset: SmoothnessPreset) => {
    const p = SMOOTHNESS_PRESETS[preset];
    onChange({ ...config, ...p });
  };

  const tierCfg = config[activeTier];
  const defaultTierCfg = DEFAULT_ANIMATION_CONFIG[activeTier];

  const kickerMotion = evaluateTierMotion(config.kicker, loopMs, 2200, config);
  const heroMotion = evaluateTierMotion(config.hero, loopMs, 2200, config);
  const tailMotion = evaluateTierMotion(config.tail, loopMs, 2200, config);

  const [bx1, by1, bx2, by2] =
    config.easingPreset === "custom"
      ? config.bezier
      : config.easingPreset === "spring"
        ? [0.22, 1.3, 0.36, 1]
        : EASING_PRESET_BEZIERS[config.easingPreset];

  const handleBezierPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const ny = Math.max(-0.5, Math.min(1.5, 1 - (event.clientY - rect.top) / rect.height));
    const next: [number, number, number, number] = [...config.bezier] as [number, number, number, number];
    if (draggingHandle === 1) {
      next[0] = Number(nx.toFixed(2));
      next[1] = Number(ny.toFixed(2));
    } else {
      next[2] = Number(nx.toFixed(2));
      next[3] = Number(ny.toFixed(2));
    }
    patch({ easingPreset: "custom", bezier: next });
  };

  const copyCurve = async () => {
    const val = JSON.stringify(config.bezier);
    try {
      await navigator.clipboard?.writeText(val);
      setCopiedNote("Copied");
      setTimeout(() => setCopiedNote(""), 1200);
    } catch {
      setCopiedNote(val);
    }
  };

  const pasteCurve = async () => {
    try {
      const raw = await navigator.clipboard?.readText();
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length === 4 && parsed.every((n) => typeof n === "number")) {
        patch({
          easingPreset: "custom",
          bezier: [
            Math.max(0, Math.min(1, parsed[0])),
            Math.max(-0.5, Math.min(1.5, parsed[1])),
            Math.max(0, Math.min(1, parsed[2])),
            Math.max(-0.5, Math.min(1.5, parsed[3])),
          ],
        });
      }
    } catch {
      // Ignore invalid clipboard content.
    }
  };

  // Sample curve path for SVG
  const curvePoints = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24;
    const y = evaluateEasing(config, t);
    return `${(t * 100).toFixed(1)},${((1 - y) * 100).toFixed(1)}`;
  }).join(" ");

  return (
    <div className="space-y-3">
      {/* Live looping preview strip + 60fps badge */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--text)] p-3 text-center text-white">
        <div className="mb-1.5 flex items-center justify-between text-[10px]">
          <span className="rounded-full bg-[var(--accent)]/20 px-2 py-0.5 font-semibold text-[#8CE0C8]">
            60fps preview
          </span>
          <button
            type="button"
            onClick={() => onChange(DEFAULT_ANIMATION_CONFIG)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-white/75 hover:text-white"
          >
            <RotateCcw size={10} /> Reset animation
          </button>
        </div>
        <div className="grid h-16 place-items-center overflow-hidden">
          <div className="space-y-0.5">
            <div
              style={{
                opacity: animationEnabled ? kickerMotion.opacity : 1,
                transform: animationEnabled
                  ? `translate(${kickerMotion.translateX}px, ${kickerMotion.translateY}px) scale(${kickerMotion.scale})`
                  : undefined,
                filter: animationEnabled && kickerMotion.blurPx > 0 ? `blur(${kickerMotion.blurPx}px)` : undefined,
              }}
              className="text-[10px] text-white/85"
            >
              Meri
            </div>
            <div
              style={{
                opacity: animationEnabled ? heroMotion.opacity : 1,
                transform: animationEnabled
                  ? `translate(${heroMotion.translateX}px, ${heroMotion.translateY}px) scale(${heroMotion.scale}) rotate(${heroMotion.rotateDeg}deg)`
                  : undefined,
                filter: animationEnabled && heroMotion.blurPx > 0 ? `blur(${heroMotion.blurPx}px)` : undefined,
              }}
              className="text-base font-black text-[#F87171]"
            >
              WEBSITE
            </div>
            <div
              style={{
                opacity: animationEnabled ? tailMotion.opacity : 1,
                transform: animationEnabled
                  ? `translate(${tailMotion.translateX}px, ${tailMotion.translateY}px) scale(${tailMotion.scale})`
                  : undefined,
              }}
              className="text-[10px] text-white/85"
            >
              kafi had tak
            </div>
          </div>
        </div>
      </div>

      <Toggle
        checked={animationEnabled}
        onChange={onToggleEnabled}
        label="Enable animations"
        helperText="Evaluated smoothly by time"
      />

      {/* Master Smoothness Presets */}
      <CollapsibleSection title="Smoothness Presets" defaultOpen>
        <div className="grid grid-cols-3 gap-1.5">
          {(["snappy", "smooth", "silky"] as SmoothnessPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => applySmoothness(preset)}
              className={`rounded-lg border py-1.5 text-xs font-semibold capitalize transition-colors ${
                config.smoothness === preset
                  ? "border-[var(--primary)] bg-[var(--soft-accent)] text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
      </CollapsibleSection>

      {/* Timing */}
      <CollapsibleSection title="Timing">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">Sync mode</span>
          <div className="flex gap-1">
            {(["speech", "design"] as AnimationSyncMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => patch({ syncMode: mode })}
                className={`rounded border px-2 py-1 text-[11px] font-semibold capitalize ${
                  config.syncMode === mode
                    ? "border-[var(--primary)] bg-[var(--soft-accent)] text-[var(--primary)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                {mode === "speech" ? "Speech word" : "Design"}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <NumericControl
            label="Speed"
            value={config.speed}
            defaultValue={DEFAULT_ANIMATION_CONFIG.speed}
            min={0.25}
            max={3}
            step={0.05}
            unit="x"
            tooltip="Playback speed multiplier for all animations"
            onChange={(v) => patch({ speed: v })}
          />
          <NumericControl
            label="Start delay"
            value={config.startDelayMs}
            defaultValue={DEFAULT_ANIMATION_CONFIG.startDelayMs}
            min={0}
            max={1500}
            step={20}
            unit="ms"
            tooltip="Delay before caption entrance starts"
            onChange={(v) => patch({ startDelayMs: v })}
          />
          <NumericControl
            label="Word stagger"
            value={config.wordStaggerMs}
            defaultValue={DEFAULT_ANIMATION_CONFIG.wordStaggerMs}
            min={0}
            max={400}
            step={10}
            unit="ms"
            tooltip="Delay between consecutive words"
            onChange={(v) => patch({ wordStaggerMs: v })}
          />
          <NumericControl
            label="Hold time"
            value={config.holdTimeMs}
            defaultValue={DEFAULT_ANIMATION_CONFIG.holdTimeMs}
            min={0}
            max={2000}
            step={50}
            unit="ms"
            tooltip="Extra hold time after entrance finishes"
            onChange={(v) => patch({ holdTimeMs: v })}
          />
        </div>
        <NumericControl
          label="Duration cap"
          value={config.durationCapMs}
          defaultValue={DEFAULT_ANIMATION_CONFIG.durationCapMs}
          min={500}
          max={12000}
          step={250}
          unit="ms"
          tooltip="Maximum active animation window per caption"
          onChange={(v) => patch({ durationCapMs: v })}
        />
      </CollapsibleSection>

      {/* Per-Tier Controls */}
      <CollapsibleSection title="Per-Tier (Kicker / Hero / Last Line)">
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ["kicker", "Kicker"],
              ["hero", "Hero"],
              ["tail", "Last Line"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTier(key)}
              className={`rounded-lg border py-1 text-[11px] font-semibold ${
                activeTier === key
                  ? "border-[var(--primary)] bg-[var(--soft-accent)] text-[var(--primary)]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <label className="block">
            <span className="text-[11px] text-[var(--muted)]">Entrance</span>
            <select
              value={tierCfg.entrance}
              onChange={(e) => patchTier(activeTier, { entrance: e.target.value as TierEntranceType })}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[11px]"
            >
              {ENTRANCE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] text-[var(--muted)]">Exit</span>
            <select
              value={tierCfg.exit}
              onChange={(e) => patchTier(activeTier, { exit: e.target.value as TierExitType })}
              className="mt-1 w-full rounded border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[11px]"
            >
              {EXIT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <NumericControl
            label="Duration"
            value={tierCfg.durationMs}
            defaultValue={defaultTierCfg.durationMs}
            min={50}
            max={1500}
            step={20}
            unit="ms"
            tooltip="Entrance duration for this tier"
            onChange={(v) => patchTier(activeTier, { durationMs: v })}
          />
          <NumericControl
            label="Delay"
            value={tierCfg.delayMs}
            defaultValue={defaultTierCfg.delayMs}
            min={0}
            max={1200}
            step={20}
            unit="ms"
            tooltip="Delay before this tier enters"
            onChange={(v) => patchTier(activeTier, { delayMs: v })}
          />
        </div>
      </CollapsibleSection>

      {/* Motion Values */}
      <CollapsibleSection title="Motion Values">
        <div className="grid grid-cols-2 gap-2.5">
          <NumericControl
            label="Distance"
            value={config.distancePx}
            defaultValue={DEFAULT_ANIMATION_CONFIG.distancePx}
            min={0}
            max={80}
            step={2}
            unit="px"
            tooltip="Travel distance for rise/drop/slide"
            onChange={(v) => patch({ distancePx: v })}
          />
          <NumericControl
            label="Start scale"
            value={config.startScale}
            defaultValue={DEFAULT_ANIMATION_CONFIG.startScale}
            min={0.3}
            max={1.5}
            step={0.05}
            tooltip="Initial scale for pop animations"
            onChange={(v) => patch({ startScale: v })}
          />
          <NumericControl
            label="Rotation"
            value={config.rotationDeg}
            defaultValue={DEFAULT_ANIMATION_CONFIG.rotationDeg}
            min={-25}
            max={25}
            step={1}
            unit="°"
            tooltip="Entrance tilt angle"
            onChange={(v) => patch({ rotationDeg: v })}
          />
          <NumericControl
            label="Blur amount"
            value={config.blurPx}
            defaultValue={DEFAULT_ANIMATION_CONFIG.blurPx}
            min={0}
            max={24}
            step={1}
            unit="px"
            tooltip="Initial Gaussian blur for blur-in"
            onChange={(v) => patch({ blurPx: v })}
          />
          <NumericControl
            label="Overshoot"
            value={config.overshoot}
            defaultValue={DEFAULT_ANIMATION_CONFIG.overshoot}
            min={0}
            max={0.6}
            step={0.05}
            tooltip="Bounce overshoot amount"
            onChange={(v) => patch({ overshoot: v })}
          />
          <NumericControl
            label="Spring tension"
            value={config.springTension}
            defaultValue={DEFAULT_ANIMATION_CONFIG.springTension}
            min={60}
            max={500}
            step={10}
            tooltip="Spring stiffness when easing is Spring"
            onChange={(v) => patch({ springTension: v })}
          />
        </div>
        <NumericControl
          label="Spring damping"
          value={config.springDamping}
          defaultValue={DEFAULT_ANIMATION_CONFIG.springDamping}
          min={6}
          max={40}
          step={1}
          tooltip="Spring damping ratio control"
          onChange={(v) => patch({ springDamping: v })}
        />
      </CollapsibleSection>

      {/* Easing & Cubic-Bezier */}
      <CollapsibleSection title="Easing & Cubic-Bezier">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">Curve preset</span>
          <select
            value={config.easingPreset}
            onChange={(e) => {
              const preset = e.target.value as EasingPreset;
              if (preset !== "spring" && preset !== "custom") {
                patch({ easingPreset: preset, bezier: EASING_PRESET_BEZIERS[preset] });
              } else {
                patch({ easingPreset: preset });
              }
            }}
            className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px]"
          >
            {EASING_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <svg
            ref={svgRef}
            viewBox="-10 -20 120 140"
            onPointerMove={handleBezierPointer}
            onPointerUp={() => setDraggingHandle(null)}
            onPointerLeave={() => setDraggingHandle(null)}
            className="h-24 w-24 shrink-0 cursor-crosshair rounded-lg border border-[var(--border)] bg-[var(--surface)]"
          >
            <line x1="0" y1="100" x2="100" y2="0" stroke="var(--border)" strokeDasharray="3 3" />
            <polyline fill="none" stroke="var(--accent)" strokeWidth="3" points={curvePoints} />
            <line x1="0" y1="100" x2={bx1 * 100} y2={(1 - by1) * 100} stroke="var(--muted)" strokeWidth="1" />
            <line x1="100" y1="0" x2={bx2 * 100} y2={(1 - by2) * 100} stroke="var(--muted)" strokeWidth="1" />
            <circle
              cx={bx1 * 100}
              cy={(1 - by1) * 100}
              r="5"
              fill="var(--primary)"
              onPointerDown={() => setDraggingHandle(1)}
              className="cursor-grab"
            />
            <circle
              cx={bx2 * 100}
              cy={(1 - by2) * 100}
              r="5"
              fill="var(--accent)"
              onPointerDown={() => setDraggingHandle(2)}
              className="cursor-grab"
            />
          </svg>

          <div className="flex-1 space-y-2">
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              {(["x1", "y1", "x2", "y2"] as const).map((axis, idx) => (
                <label key={axis} className="flex items-center justify-between gap-1">
                  <span className="text-[var(--muted)]">{axis}</span>
                  <input
                    type="number"
                    step={0.05}
                    min={idx % 2 === 0 ? 0 : -0.5}
                    max={idx % 2 === 0 ? 1 : 1.5}
                    value={config.bezier[idx]}
                    onChange={(e) => {
                      const next = [...config.bezier] as [number, number, number, number];
                      next[idx] = Number(e.target.value) || 0;
                      patch({ easingPreset: "custom", bezier: next });
                    }}
                    className="w-14 rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 font-mono"
                  />
                </label>
              ))}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={copyCurve}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] py-1 text-[10px] font-semibold"
              >
                <Copy size={11} /> {copiedNote || "Copy"}
              </button>
              <button
                type="button"
                onClick={pasteCurve}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-[var(--border)] bg-[var(--surface)] py-1 text-[10px] font-semibold"
              >
                <Clipboard size={11} /> Paste
              </button>
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Quality & Glow */}
      <CollapsibleSection title="Motion Blur & Glow Emphasis">
        <NumericControl
          label="Motion blur sub-frames"
          value={config.motionBlurSubframes}
          defaultValue={DEFAULT_ANIMATION_CONFIG.motionBlurSubframes}
          min={1}
          max={8}
          step={1}
          tooltip="Temporal supersampling sub-frames during export"
          onChange={(v) => patch({ motionBlurSubframes: v })}
        />
        {config.motionBlurSubframes > 1 && (
          <p className="rounded bg-[var(--soft-accent)] px-2 py-1 text-[10px] font-medium text-[var(--warning)]">
            Temporal supersampling ({config.motionBlurSubframes}x) increases canvas export time.
          </p>
        )}

        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--muted)]">Glow pulse</span>
          <div className="flex gap-1">
            {(["off", "pulse", "breathe"] as GlowPulseMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => patch({ glowMode: mode })}
                className={`rounded border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                  config.glowMode === mode
                    ? "border-[var(--primary)] bg-[var(--soft-accent)] text-[var(--primary)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <Toggle
          checked={config.shakeEmphasis}
          onChange={(v) => patch({ shakeEmphasis: v })}
          label="Shake on emphasis words"
        />

        <NumericControl
          label="Highlight transition"
          value={config.highlightTransitionMs}
          defaultValue={DEFAULT_ANIMATION_CONFIG.highlightTransitionMs}
          min={20}
          max={400}
          step={10}
          unit="ms"
          tooltip="Active-word color transition speed"
          onChange={(v) => patch({ highlightTransitionMs: v })}
        />
      </CollapsibleSection>
    </div>
  );
}
