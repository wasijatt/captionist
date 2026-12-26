"use client";

import { useMemo, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Copy,
  Heart,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  Star,
  Trash2,
} from "lucide-react";
import type { CaptionAlignment, CaptionPosition, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "@/lib/templates/schema";
import { BUILTIN_TEMPLATES } from "@/lib/templates/registry";
import { DEFAULT_ANIMATION_CONFIG } from "@/lib/templates/animation";
import { computeResponsiveFontSize, DEFAULT_TEXT_SIZE_PERCENT, TEXT_SIZE_PRESETS } from "@/lib/templates/sizing";
import LottieTemplatePreview from "./LottieTemplatePreview";
import AnimationControlsPanel from "./AnimationControlsPanel";
import Toggle from "./Toggle";

interface CaptionDesignPanelProps {
  activeTemplate: CaptionTemplate;
  outputScript?: string;
  customTemplates: CaptionTemplate[];
  favoriteIds: string[];
  featuredIds: string[];
  style: CaptionStyle;
  onSelectTemplate: (template: CaptionTemplate) => void;
  onResetToTemplate: () => void;
  onSaveCustomTemplate: (name: string) => void;
  onDuplicateTemplate: (template: CaptionTemplate) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleFeatured: (id: string) => void;
  onResegmentByWordCount?: (wordsPerCaption: number) => void;
  onChange: (next: CaptionStyle) => void;
  videoWidth?: number;
  videoHeight?: number;
}

const FONT_OPTIONS = [
  { value: "Poppins", label: "Poppins (Creator)" },
  { value: "Noto Sans", label: "Noto Sans (Clean)" },
  { value: "Bebas Neue", label: "Bebas Neue (Reels Bold)" },
  { value: "VT323", label: "VT323 (Pixelated Retro)" },
  { value: "Kaushan Script", label: "Kaushan Script (Brush)" },
  { value: "Luckiest Guy", label: "Luckiest Guy (Mr Beast Bold)" },
  { value: "Bangers", label: "Bangers (Tabahi Comic)" },
  { value: "Caveat", label: "Caveat (Usman Handwritten)" },
  { value: "Libre Bodoni", label: "Libre Bodoni (Editorial Serif)" },
  { value: "Noto Sans Arabic", label: "Noto Sans Arabic (Urdu)" },
  { value: "Noto Sans Devanagari", label: "Noto Sans Devanagari (Hindi)" },
];

const CATEGORIES = ["All", "Animated", "Minimal & Urdu"] as const;
const COLOR_SWATCHES = ["#FFFFFF", "#FACC15", "#4ADE80", "#22D3EE", "#FB7185", "#000000"];
const LOCKUP_TIERS = [
  {
    label: "Kicker",
    xKey: "kickerX",
    yKey: "kickerY",
    alignmentKey: "kickerAlignment",
    fontKey: "kickerFontFamily",
    sizeKey: "kickerSizeScale",
    colorKey: "kickerColor",
    defaultX: 4,
    defaultY: 50,
    defaultAlignment: "left",
    defaultColor: "#FFFFFF",
  },
  {
    label: "Hero headline",
    xKey: "headlineX",
    yKey: "headlineY",
    alignmentKey: "headlineAlignment",
    fontKey: "headlineFontFamily",
    sizeKey: "headlineSizeScale",
    colorKey: "headlineColor",
    defaultX: 50,
    defaultY: 50,
    defaultAlignment: "center",
    defaultColor: "#D90002",
  },
  {
    label: "Tail line",
    xKey: "tailX",
    yKey: "tailY",
    alignmentKey: "tailAlignment",
    fontKey: "tailFontFamily",
    sizeKey: "tailSizeScale",
    colorKey: "tailColor",
    defaultX: 96,
    defaultY: 50,
    defaultAlignment: "right",
    defaultColor: "#FFFFFF",
  },
] as const;

export default function CaptionDesignPanel({
  activeTemplate,
  outputScript,
  customTemplates,
  favoriteIds,
  featuredIds,
  style,
  onSelectTemplate,
  onResetToTemplate,
  onSaveCustomTemplate,
  onDuplicateTemplate,
  onDeleteCustomTemplate,
  onToggleFavorite,
  onToggleFeatured,
  onResegmentByWordCount,
  onChange,
  videoWidth = 1080,
  videoHeight = 1920,
}: CaptionDesignPanelProps) {
  const [tab, setTab] = useState<"templates" | "customize" | "animation">("templates");
  const [search, setSearch] = useState("");
  const [settingsSearch, setSettingsSearch] = useState("");
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("All");
  const [customName, setCustomName] = useState("");

  const patch = (partial: Partial<CaptionStyle>) => onChange({ ...style, ...partial });

  const allTemplates = useMemo(
    () => [...customTemplates, ...BUILTIN_TEMPLATES],
    [customTemplates]
  );

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (q && !t.name.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) {
        return false;
      }
      if (category === "Animated") {
        return t.category === "Bold" || t.category === "Creator" || t.category === "Kinetic" || t.category === "Extraordinary";
      }
      if (category === "Minimal & Urdu") {
        return t.category === "Minimal" || t.category === "Social" || t.category === "Urdu & Roman" || t.urduFriendly || t.rtl;
      }
      return true;
    });
  }, [allTemplates, search, category]);

  const setPresetPosition = (position: CaptionPosition) => {
    const y = position === "top" ? 14 : position === "middle" ? 50 : 82;
    patch({ position, positionY: y });
  };

  const shuffleTemplate = () => {
    const outputIsLatin = outputScript !== "urdu" && outputScript !== "devanagari";
    const available = filteredTemplates.filter((template) => {
      const latinOnly =
        template.kind === "lockup" ||
        (template.supportedScripts?.length === 1 && template.supportedScripts[0] === "latin");
      return outputIsLatin || !latinOnly;
    });
    const alternatives = available.filter((template) => template.id !== activeTemplate.id);
    const choices = alternatives.length ? alternatives : available;
    if (choices.length) {
      onSelectTemplate(choices[Math.floor(Math.random() * choices.length)]);
    }
  };

  const previewSnippet = "Create content that connects";

  return (
    <aside className="panel flex h-full flex-col overflow-hidden">
      <div className="flex border-b border-slate-200 px-3 pt-2 text-xs font-bold ">
        <button
          type="button"
          onClick={() => setTab("templates")}
          className={`border-b-2 px-3 py-2 ${
            tab === "templates"
              ? "border-emerald-500 text-emerald-600 "
              : "border-transparent text-slate-500"
          }`}
        >
          Style Gallery ({allTemplates.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("customize")}
          className={`border-b-2 px-3 py-2 ${
            tab === "customize"
              ? "border-emerald-500 text-emerald-600 "
              : "border-transparent text-slate-500"
          }`}
        >
          Customize
        </button>
        <button
          type="button"
          onClick={() => setTab("animation")}
          className={`border-b-2 px-3 py-2 ${
            tab === "animation"
              ? "border-emerald-500 text-emerald-600 "
              : "border-transparent text-slate-500"
          }`}
        >
          Animation
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {tab === "templates" ? (
          <>
            <div className="flex gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search templates..."
                  className="w-full rounded-lg border border-slate-200 bg-transparent py-1.5 pl-8 pr-2 "
                />
              </div>
              <button
                type="button"
                onClick={shuffleTemplate}
                disabled={!filteredTemplates.length}
                title="Choose a random available caption style"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 font-bold text-violet-700 transition hover:border-violet-400 hover:bg-violet-100 disabled:opacity-40"
              >
                <Shuffle size={12} /> Surprise me
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                    category === cat
                      ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--surface)]"
                      : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--primary)]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2">
              {filteredTemplates.map((tpl) => {
                const isSelected = tpl.id === activeTemplate.id;
                const isFav = favoriteIds.includes(tpl.id);
                const isFeat = tpl.featured || featuredIds.includes(tpl.id);
                const isCustom = customTemplates.some((c) => c.id === tpl.id);
                const latinOnly =
                  tpl.kind === "lockup" ||
                  tpl.supportedScripts?.length === 1 &&
                  tpl.supportedScripts[0] === "latin";
                const outputIsLatin =
                  outputScript !== "urdu" &&
                  outputScript !== "devanagari";
                const blockedByScript = latinOnly && !outputIsLatin;
                const thumbText = tpl.rtl ? "میری ویب کافی حد تک" : tpl.uppercase ? previewSnippet.toUpperCase() : previewSnippet;

                return (
                  <div
                    key={tpl.id}
                    onClick={() => !blockedByScript && onSelectTemplate(tpl)}
                    aria-disabled={blockedByScript}
                    className={`group cursor-pointer rounded-[14px] border p-2.5 ${
                      isSelected
                        ? "border-[var(--primary)] bg-[var(--accent-soft)] shadow-[0_6px_18px_rgba(4,124,88,0.14)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]"
                    } ${blockedByScript ? "cursor-not-allowed opacity-55" : ""}`}
                  >
                    {/* Header: Name + badge + Favorite star */}
                    <div className="mb-2 flex items-center justify-between gap-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-[11px] font-bold text-[var(--text)]">{tpl.name}</p>
                        {tpl.featured && (
                          <span className="shrink-0 rounded-full bg-[#FACC15] px-1.5 py-0.5 text-[8px] font-extrabold text-[#1E1702]">
                            PRO
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        title="Favorite"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(tpl.id);
                        }}
                        className={`p-0.5 ${isFav ? "text-[var(--primary)]" : "text-[var(--olive)] hover:text-[var(--primary)]"}`}
                      >
                        <Star size={12} fill={isFav ? "currentColor" : "none"} />
                      </button>
                    </div>

                    {/* Attractive studio slate preview canvas (always live typography) */}
                    <div
                      className="mb-2 grid h-16 place-items-center overflow-hidden rounded-[10px] border border-white/10 px-2 text-center"
                      style={{
                        background:
                          "radial-gradient(circle at 22% 18%, rgba(4,124,88,0.22), transparent 55%), radial-gradient(circle at 82% 85%, rgba(140,136,107,0.16), transparent 50%), linear-gradient(145deg, #161A22 0%, #1F2530 55%, #101319 100%)",
                      }}
                    >
                      {tpl.wordLayout === "gfxm-orange" ? (
                        <div className="relative inline-flex items-center justify-center">
                          <span
                            style={{
                              fontFamily: `"Bebas Neue", sans-serif`,
                              fontWeight: 700,
                              fontSize: "28px",
                              lineHeight: 0.9,
                              letterSpacing: "0.02em",
                              background: `linear-gradient(180deg, #FFB703 0%, ${isSelected ? style.activeWordColor : tpl.colors.highlight} 58%, #C2410C 100%)`,
                              WebkitBackgroundClip: "text",
                              backgroundClip: "text",
                              color: "transparent",
                              filter: "drop-shadow(0 2px 6px rgba(0,0,0,0.65))",
                            }}
                          >
                            GFXMENTOR
                          </span>
                          <span
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap"
                            style={{
                              fontFamily: `"Libre Bodoni", Georgia, serif`,
                              fontStyle: "italic",
                              fontWeight: 700,
                              fontSize: "9px",
                              color: isSelected ? style.color : tpl.colors.text,
                              textShadow: "0 1px 6px rgba(0,0,0,0.95)",
                            }}
                          >
                            Welcome to
                          </span>
                        </div>
                      ) : tpl.wordLayout === "ij-cream" ? (
                        <div className="inline-flex flex-col items-stretch leading-none">
                          <div
                            className="flex w-full items-center justify-between gap-2"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 500,
                              fontSize: "8px",
                              letterSpacing: "0.08em",
                              color: isSelected ? style.color : tpl.colors.text,
                              marginBottom: "2px",
                            }}
                          >
                            <span>HELLO</span>
                            <span>JEE</span>
                            <span>I&apos;M</span>
                          </div>
                          <span
                            className="whitespace-nowrap"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 700,
                              fontSize: "16px",
                              lineHeight: 0.95,
                              color: isSelected ? style.color : tpl.colors.text,
                              textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                            }}
                          >
                            IRFAN JUNEJO
                          </span>
                        </div>
                      ) : tpl.wordLayout === "usman-script" ? (
                        <div
                          className="inline-flex flex-col items-center rounded-[8px] px-3 py-1 leading-none"
                          style={{ background: "rgba(250, 246, 240, 0.96)" }}
                        >
                          <span
                            style={{
                              fontFamily: `"Caveat", cursive`,
                              fontWeight: 700,
                              fontSize: "10px",
                              color: isSelected ? style.color : tpl.colors.text,
                            }}
                          >
                            Arey Maalik, mein houn
                          </span>
                          <span
                            style={{
                              fontFamily: `"Caveat", cursive`,
                              fontWeight: 700,
                              fontSize: "18px",
                              lineHeight: 0.85,
                              color: isSelected ? style.color : tpl.colors.text,
                            }}
                          >
                            Usman
                          </span>
                          <svg viewBox="0 0 120 8" className="mt-0.5 h-2 w-20" fill="none">
                            <path
                              d="M2 6 C36 1, 84 1, 118 5"
                              stroke={isSelected ? style.activeWordColor : tpl.colors.highlight}
                              strokeWidth="2.5"
                              strokeLinecap="round"
                            />
                          </svg>
                        </div>
                      ) : tpl.raw ? (
                        <LottieTemplatePreview
                          raw={tpl.raw}
                          text={
                            tpl.id === "editorial-red-lockup"
                              ? "Creat Content for viral reels"
                              : previewSnippet
                          }
                          captionStyle={style}
                          templateFontSize={tpl.fontSize}
                          fixedText={tpl.fixedText}
                          templateFontFamily={tpl.fontFamily}
                          layoutMode={typeof tpl.lockup?.layoutMode === "string" ? tpl.lockup.layoutMode : undefined}
                          thumbnail
                          loop
                          className="h-full w-full"
                        />
                      ) : tpl.wordLayout === "islamabad-circle" ? (
                        <div className="flex flex-col items-start text-left leading-[0.9]">
                          <div className="relative inline-block">
                            <svg viewBox="0 0 110 34" className="pointer-events-none absolute -left-[8%] -top-[14%] h-[128%] w-[116%]" fill="none">
                              <path d="M9 18 C6 5, 99 3, 104 16 C108 28, 15 31, 6 20" stroke={isSelected ? style.activeWordColor : tpl.colors.highlight} strokeWidth="2.2" strokeLinecap="round" />
                            </svg>
                            <span style={{ display: "inline-block", fontFamily: `"Bebas Neue", sans-serif`, fontWeight: 700, fontSize: "13px", color: isSelected ? style.color : tpl.colors.text, transform: "skewX(-10deg)" }}>HELLO AND</span>
                          </div>
                          <span style={{ display: "inline-block", fontFamily: `"Bebas Neue", sans-serif`, fontWeight: 700, fontSize: "13px", color: isSelected ? style.color : tpl.colors.text, transform: "skewX(-10deg)" }}>WELCOME TO</span>
                          <span style={{ display: "inline-block", fontFamily: `"Kaushan Script", cursive`, fontSize: "9px", color: isSelected ? style.color : tpl.colors.text }}>let&apos;s make great.</span>
                        </div>
                      ) : tpl.wordLayout === "spotlight-punch" ? (
                        <div className="flex flex-col items-center justify-center leading-[0.95]">
                          <div className="flex items-baseline gap-1">
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 700, fontSize: "8px", color: isSelected ? style.color : tpl.colors.text }}>PACHAS</span>
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "15px", color: isSelected ? style.activeWordColor : tpl.colors.highlight }}>RUPAYE</span>
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 700, fontSize: "8px", color: isSelected ? style.color : tpl.colors.text }}>MEIN</span>
                          </div>
                          <div className="flex items-baseline gap-1">
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 700, fontSize: "8px", color: isSelected ? style.color : tpl.colors.text }}>SAARE</span>
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "14px", color: isSelected ? style.activeWordColor : tpl.colors.highlight }}>PRODUCT</span>
                          </div>
                        </div>
                      ) : tpl.wordLayout === "editorial-nestled-red" ? (
                        <div className="inline-flex flex-col items-stretch leading-none">
                          <span
                            className="self-start text-left"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 500,
                              fontSize: "8px",
                              color: isSelected ? style.color : tpl.colors.text,
                              marginLeft: "22%",
                              marginBottom: "-0.35em",
                            }}
                          >
                            Creat
                          </span>
                          <span
                            className="text-center"
                            style={{
                              fontFamily: `"Libre Bodoni", Georgia, serif`,
                              fontWeight: 700,
                              fontSize: "21px",
                              lineHeight: 0.9,
                              color: isSelected ? style.activeWordColor : tpl.colors.highlight,
                              textShadow: `1px 1px 4px #510606, 0 0 8px ${isSelected ? style.activeWordColor : tpl.colors.highlight}88`,
                            }}
                          >
                            Content
                          </span>
                          <span
                            className="self-end text-right"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 400,
                              fontSize: "8px",
                              color: isSelected ? style.color : tpl.colors.text,
                              marginTop: "0.1em",
                            }}
                          >
                            for viral reels
                          </span>
                        </div>
                      ) : tpl.wordLayout === "goa-swirl" ? (
                        <div className="flex flex-col items-center justify-center leading-tight">
                          <div className="flex items-baseline gap-1">
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "12px", color: isSelected ? style.color : tpl.colors.text }}>Welcome</span>
                            <span style={{ fontFamily: `"Kaushan Script", cursive`, fontSize: "14px", color: isSelected ? style.activeWordColor : tpl.colors.highlight, textShadow: `0 0 8px ${isSelected ? style.activeWordColor : tpl.colors.highlight}` }}>to</span>
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "12px", color: isSelected ? style.color : tpl.colors.text }}>Captionist.</span>
                          </div>
                          <svg viewBox="0 0 180 24" className="h-3.5 w-32" fill="none">
                            <path d="M4 16 C28 1, 60 2, 66 12 C71 21, 46 22, 44 12 C42 2, 86 1, 98 12 C110 21, 84 22, 83 12 C82 2, 128 2, 140 12 C150 21, 125 22, 126 11 C128 2, 162 4, 176 12" stroke={isSelected ? style.activeWordColor : tpl.colors.highlight} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1.5 5" />
                          </svg>
                        </div>
                      ) : tpl.wordLayout === "karachi-glow" ? (
                        <div className="flex flex-col items-center justify-center leading-tight">
                          <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 600, fontSize: "8px", letterSpacing: "0.08em", color: isSelected ? style.color : tpl.colors.text, textShadow: "0 0 6px rgba(255,255,255,0.6)" }}>HELLO AND</span>
                          <span style={{ fontFamily: `"Libre Bodoni", Georgia, serif`, fontWeight: 700, fontSize: "13px", color: isSelected ? style.activeWordColor : tpl.colors.highlight, textShadow: `0 0 12px ${isSelected ? style.activeWordColor : tpl.colors.highlight}` }}>WELCOME TO CAPTIONIST.</span>
                        </div>
                      ) : tpl.wordLayout === "liquid-glass-pill" ? (
                        <div className="rounded-[10px] border border-white/25 bg-white/15 px-3 py-1.5 backdrop-blur-md">
                          <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 500, fontSize: "12px", color: isSelected ? style.color : tpl.colors.text }}>
                            Welcome to <span style={{ opacity: 0.35 }}>Captionist.</span>
                          </span>
                        </div>
                      ) : tpl.wordLayout === "dynamic-editorial" ? (
                        <div className="flex flex-col items-center justify-center leading-[0.9]">
                          <span style={{ fontFamily: `"Libre Bodoni", Georgia, serif`, fontStyle: "italic", fontWeight: 700, fontSize: "11px", color: isSelected ? style.color : tpl.colors.text }}>Hello</span>
                          <div className="flex items-baseline gap-1">
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 700, fontSize: "8px", color: isSelected ? style.color : tpl.colors.text }}>and</span>
                            <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "16px", color: isSelected ? style.activeWordColor : tpl.colors.highlight }}>WELCOME</span>
                          </div>
                          <span style={{ fontFamily: `"Libre Bodoni", Georgia, serif`, fontStyle: "italic", fontWeight: 700, fontSize: "11px", color: isSelected ? style.color : tpl.colors.text }}>to Captionist.</span>
                        </div>
                      ) : tpl.wordLayout === "devin-jatho-duo" ? (
                        <div className="flex flex-col items-center justify-center leading-tight">
                          <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "12px", color: isSelected ? style.color : tpl.colors.text, textShadow: "0 0 8px rgba(255,255,255,0.65)" }}>HELLO AND</span>
                          <span style={{ fontFamily: `"Poppins", sans-serif`, fontWeight: 800, fontSize: "13px", color: isSelected ? style.activeWordColor : tpl.colors.highlight, textShadow: `0 0 12px ${isSelected ? style.activeWordColor : tpl.colors.highlight}` }}>WELCOME TO CAPTIONIST.</span>
                        </div>
                      ) : tpl.wordLayout === "wasi-editorial" ? (
                        <div className="inline-flex flex-col items-stretch leading-none">
                          <span
                            className="self-start text-left"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 700,
                              fontSize: "9px",
                              color: isSelected ? style.color : tpl.colors.text,
                            }}
                          >
                            Hello and
                          </span>
                          <span
                            className="text-center tracking-tight"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 800,
                              fontSize: "20px",
                              lineHeight: 0.92,
                              color: isSelected ? style.activeWordColor : tpl.colors.highlight,
                              textShadow: `0 0 10px ${isSelected ? style.activeWordColor : tpl.colors.highlight}66`,
                            }}
                          >
                            WELCOME
                          </span>
                          <span
                            className="self-end text-right"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 700,
                              fontSize: "9px",
                              color: isSelected ? style.color : tpl.colors.text,
                            }}
                          >
                            to Captionist.
                          </span>
                        </div>
                      ) : tpl.wordLayout === "black-punch-slam" ? (
                        <span
                          className="line-clamp-1 tracking-wider"
                          style={{
                            fontFamily: `"Bebas Neue", sans-serif`,
                            fontWeight: 700,
                            fontSize: "20px",
                            color: isSelected ? style.color : tpl.colors.text,
                            WebkitTextStroke: "1px #FFFFFF",
                            textShadow: "0 0 8px rgba(255,255,255,0.4), 0 2px 6px rgba(0,0,0,0.85)",
                          }}
                        >
                          WELCOME TO CAPTIONIST.
                        </span>
                      ) : tpl.wordLayout === "tabahi-slam" ? (
                        <span
                          className="line-clamp-1 tracking-wider"
                          style={{
                            fontFamily: `"Bangers", "Bebas Neue", sans-serif`,
                            fontWeight: 400,
                            fontSize: "19px",
                            color: isSelected ? style.color : tpl.colors.text,
                            WebkitTextStroke: "3px #000000",
                            paintOrder: "stroke fill",
                            textShadow: "0 2px 0 #000000, 0 3px 8px rgba(0,0,0,0.75)",
                          }}
                        >
                          WELCOME TO CAPTIONIST.
                        </span>
                      ) : tpl.wordLayout === "mr-beast-pop" ? (
                        <span
                          className="line-clamp-1 tracking-wide"
                          style={{
                            fontFamily: `"Luckiest Guy", "Bebas Neue", sans-serif`,
                            fontWeight: 400,
                            fontSize: "15px",
                            color: isSelected ? style.color : tpl.colors.text,
                            WebkitTextStroke: "3px #000000",
                            paintOrder: "stroke fill",
                            textShadow: "0 2px 0 #000000, 0 3px 8px rgba(0,0,0,0.75)",
                          }}
                        >
                          WELCOME TO CAPTIONIST.
                        </span>
                      ) : tpl.wordLayout === "muzaffargarh-duo" ? (
                        <div className="flex flex-col items-center justify-center leading-none">
                          <span
                            style={{
                              fontFamily: `"Bebas Neue", sans-serif`,
                              fontWeight: 700,
                              fontSize: "15px",
                              letterSpacing: "0.04em",
                              color: isSelected ? style.activeWordColor : tpl.colors.highlight,
                              textShadow: `0 0 12px ${isSelected ? style.activeWordColor : tpl.colors.highlight}`,
                            }}
                          >
                            HELLO AND
                          </span>
                          <span
                            className="-mt-1"
                            style={{
                              fontFamily: `"Kaushan Script", "Poppins", cursive, sans-serif`,
                              fontWeight: 400,
                              fontSize: "16px",
                              color: isSelected ? style.color : tpl.colors.text,
                              textShadow: "0 2px 6px rgba(0,0,0,0.65)",
                            }}
                          >
                            Welcome to Captionist.
                          </span>
                        </div>
                      ) : tpl.wordLayout === "kathmandu-stack" ? (
                        <div className="flex flex-col items-center justify-center leading-[0.88] tracking-tight">
                          <div className="flex items-baseline gap-1">
                            <span
                              style={{
                                fontFamily: `"Poppins", sans-serif`,
                                fontWeight: 800,
                                fontSize: "12px",
                                color: isSelected ? style.color : tpl.colors.text,
                                textShadow: `0 0 8px ${(isSelected ? style.color : tpl.colors.text)}66`,
                              }}
                            >
                              hello
                            </span>
                            <span
                              style={{
                                fontFamily: `"Poppins", sans-serif`,
                                fontWeight: 800,
                                fontSize: "16px",
                                color: isSelected ? style.activeWordColor : tpl.colors.highlight,
                                textShadow: `0 0 12px ${isSelected ? style.activeWordColor : tpl.colors.highlight}`,
                              }}
                            >
                              and
                            </span>
                          </div>
                          <div className="-mt-0.5 flex items-baseline gap-1">
                            <span
                              style={{
                                fontFamily: `"Poppins", sans-serif`,
                                fontWeight: 800,
                                fontSize: "16px",
                                color: isSelected ? style.activeWordColor : tpl.colors.highlight,
                                textShadow: `0 0 12px ${isSelected ? style.activeWordColor : tpl.colors.highlight}`,
                              }}
                            >
                              welcome
                            </span>
                            <span
                              style={{
                                fontFamily: `"Poppins", sans-serif`,
                                fontWeight: 800,
                                fontSize: "9px",
                                color: isSelected ? style.color : tpl.colors.text,
                              }}
                            >
                              to
                            </span>
                          </div>
                          <span
                            className="-mt-0.5"
                            style={{
                              fontFamily: `"Poppins", sans-serif`,
                              fontWeight: 800,
                              fontSize: "13px",
                              color: isSelected ? style.color : tpl.colors.text,
                              textShadow: `0 0 8px ${(isSelected ? style.color : tpl.colors.text)}55`,
                            }}
                          >
                            captionist.
                          </span>
                        </div>
                      ) : tpl.wordLayout === "bottom-scatter" ? (
                        <div className="relative h-full w-full overflow-hidden">
                          {previewSnippet.split(/\s+/).slice(0, 5).map((word, index) => (
                            <span
                              key={`${word}-${index}`}
                              className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-black"
                              style={{
                                left: `${15 + ((index * 37) % 70)}%`,
                                top: `${67 + ((index * 17) % 22)}%`,
                                fontFamily: `"${tpl.fontFamily}", Poppins, sans-serif`,
                                fontSize: `${9 + (index % 3)}px`,
                                color: index % 2 === 0 ? (isSelected ? style.color : tpl.colors.text) : (isSelected ? style.activeWordColor : tpl.colors.highlight),
                                textShadow: `0 1px 5px ${tpl.colors.outline}`,
                              }}
                            >
                              {tpl.uppercase ? word.toUpperCase() : word}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span
                          dir={tpl.rtl ? "rtl" : "ltr"}
                          style={{
                            fontFamily: `"${tpl.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Arabic", sans-serif`,
                            fontWeight: tpl.fontWeight,
                            letterSpacing: tpl.letterSpacing ? `${tpl.letterSpacing}px` : undefined,
                            color: isSelected ? style.color : tpl.colors.text,
                            backgroundColor: tpl.backgroundEnabled ? (isSelected ? style.backgroundColor : tpl.colors.background) : "transparent",
                            padding: tpl.backgroundEnabled ? "2px 6px" : undefined,
                            borderRadius: tpl.backgroundEnabled ? "4px" : undefined,
                            textShadow: !tpl.backgroundEnabled ? `0 1px 3px ${tpl.colors.outline}` : undefined,
                          }}
                          className={`line-clamp-1 ${tpl.fontFamily === "VT323" ? "text-[18px] tracking-wider" : "text-[12px]"}`}
                        >
                          {tpl.id === "pixelated-word" ? "WELCOME TO CAPTIONIST." : thumbText}
                        </span>
                      )}
                    </div>

                    {/* On-the-spot inline Colors editor + Remove Style button when active */}
                    {isSelected && (
                      <div className="mb-1.5 space-y-2" onClick={(e) => e.stopPropagation()}>
                        <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-2">
                          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--olive)]">
                            Colors
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-[var(--text-secondary)]">Primary</span>
                            <div className="flex items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5">
                              <input
                                type="color"
                                value={/^#[0-9a-fA-F]{6}$/.test(style.color) ? style.color : "#FFFFFF"}
                                onChange={(e) => patch({ color: e.target.value.toUpperCase() })}
                                aria-label={`${tpl.name} primary color`}
                                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                              />
                              <span className="text-[10px] text-[var(--olive)]">#</span>
                              <input
                                type="text"
                                maxLength={6}
                                value={style.color.replace(/^#/, "").toUpperCase()}
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6);
                                  if (cleaned.length === 6) {
                                    patch({ color: `#${cleaned.toUpperCase()}` });
                                  }
                                }}
                                aria-label={`${tpl.name} primary hex`}
                                className="w-14 bg-transparent font-mono text-[11px] font-semibold text-[var(--text)] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => patch({ color: tpl.colors.text })}
                                title="Reset primary color"
                                className="rounded p-0.5 text-[var(--olive)] hover:text-[var(--primary)]"
                              >
                                <RotateCcw size={11} />
                              </button>
                            </div>
                          </div>

                          {tpl.colors.highlight.toLowerCase() !== tpl.colors.text.toLowerCase() && (
                            <div className="mt-1.5 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-medium text-[var(--text-secondary)]">Accent</span>
                              <div className="flex items-center gap-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5">
                                <input
                                  type="color"
                                  value={/^#[0-9a-fA-F]{6}$/.test(style.activeWordColor) ? style.activeWordColor : "#FACC15"}
                                  onChange={(e) => patch({ activeWordColor: e.target.value.toUpperCase() })}
                                  aria-label={`${tpl.name} accent color`}
                                  className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
                                />
                                <span className="text-[10px] text-[var(--olive)]">#</span>
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={style.activeWordColor.replace(/^#/, "").toUpperCase()}
                                  onChange={(e) => {
                                    const cleaned = e.target.value.replace(/[^0-9a-fA-F]/g, "").slice(0, 6);
                                    if (cleaned.length === 6) {
                                      patch({ activeWordColor: `#${cleaned.toUpperCase()}` });
                                    }
                                  }}
                                  aria-label={`${tpl.name} accent hex`}
                                  className="w-14 bg-transparent font-mono text-[11px] font-semibold text-[var(--text)] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => patch({ activeWordColor: tpl.colors.highlight })}
                                  title="Reset accent color"
                                  className="rounded p-0.5 text-[var(--olive)] hover:text-[var(--primary)]"
                                >
                                  <RotateCcw size={11} />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={onResetToTemplate}
                          className="wraith-primary-btn w-full rounded-[10px] py-1.5 text-[11px] font-bold"
                        >
                          Remove Style
                        </button>
                      </div>
                    )}

                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="truncate text-[10px] text-[var(--muted)]">{tpl.category}</p>
                        {tpl.category === "Extraordinary" && (
                          <span className="mt-1 inline-flex rounded-full border border-[#F5C26B]/40 bg-[#F5C26B]/10 px-1.5 py-0.5 text-[8px] font-bold text-[#B7791F]">
                            Extraordinary
                          </span>
                        )}
                        {latinOnly && (
                          <span className="mt-1 ml-1 inline-flex rounded-full border border-[var(--border)] px-1.5 py-0.5 text-[8px] font-bold text-[var(--muted)]">
                            {blockedByScript ? "Latin scripts only" : "Latin only"}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        title="Featured"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFeatured(tpl.id);
                        }}
                        className={`p-0.5 ${isFeat ? "text-amber-400" : "text-slate-400 hover:text-amber-300"}`}
                      >
                        <Star size={11} fill={isFeat ? "currentColor" : "none"} />
                      </button>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                      {tpl.exportsViaCanvas ? (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 ">
                          Exports via canvas
                        </span>
                      ) : (
                        <span className="text-[9px] text-slate-400">{tpl.animation.type}</span>
                      )}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title="Duplicate"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDuplicateTemplate(tpl);
                          }}
                          className="text-slate-400 hover:text-emerald-500"
                        >
                          <Copy size={11} />
                        </button>
                        {isCustom && (
                          <button
                            type="button"
                            title="Delete custom template"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteCustomTemplate(tpl.id);
                            }}
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 size={11} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-1.5 border-t border-slate-200 pt-2.5 ">
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Save current as template..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-2 py-1 "
              />
              <button
                type="button"
                onClick={() => {
                  if (!customName.trim()) return;
                  onSaveCustomTemplate(customName.trim());
                  setCustomName("");
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 font-bold text-slate-950"
              >
                <Save size={12} /> Save
              </button>
            </div>
          </>
        ) : tab === "animation" ? (
          <AnimationControlsPanel
            config={style.animationConfig ?? DEFAULT_ANIMATION_CONFIG}
            animationEnabled={style.animationEnabled}
            onToggleEnabled={(enabled) => patch({ animationEnabled: enabled })}
            onChange={(nextAnim) =>
              patch({
                animationConfig: nextAnim,
                animationSpeed: nextAnim.speed,
              })
            }
          />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--primary)]">
                {activeTemplate.name}
              </span>
              <button
                type="button"
                onClick={onResetToTemplate}
                className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 text-[11px] hover:border-[var(--primary)]"
              >
                <RotateCcw size={11} /> Reset to original
              </button>
            </div>
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-2.5 text-[var(--muted)]" />
              <input
                value={settingsSearch}
                onChange={(e) => setSettingsSearch(e.target.value)}
                placeholder="Filter settings (font, size, position, color)..."
                className="w-full rounded-lg border border-[var(--border)] bg-transparent py-1.5 pl-7 pr-2 text-[11px]"
              />
            </div>

            {activeTemplate.kind === "lockup" && (
              <section className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-2.5">
                <div className="mb-2">
                  <span className="font-bold text-[var(--text)]">Tune each text line</span>
                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                    Set the kicker, hero, and tail independently for a reel-ready lockup.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          fontSize: activeTemplate.fontSize,
                          textSizePercent: 100,
                          kickerSizeScale: 100,
                          headlineSizeScale: 100,
                          tailSizeScale: 100,
                          smallTextScale: 100,
                        })
                      }
                      className="rounded border border-violet-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-900 hover:bg-violet-100"
                    >
                      Original size (100%)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          animationEnabled: true,
                          animationSpeed: 1,
                          animationConfig: {
                            ...(style.animationConfig ?? DEFAULT_ANIMATION_CONFIG),
                            syncMode: "design",
                            startDelayMs: Math.round((20 / 60) * 1000),
                            speed: 1,
                          },
                        })
                      }
                      className="rounded border border-violet-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-900 hover:bg-violet-100"
                    >
                      Original timing
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patch({
                          fontSize: activeTemplate.fontSize,
                          textSizePercent: 100,
                          kickerSizeScale: 100,
                          headlineSizeScale: 100,
                          tailSizeScale: 100,
                          smallTextScale: 100,
                          animationEnabled: true,
                          animationSpeed: 1,
                          animationConfig: {
                            ...(style.animationConfig ?? DEFAULT_ANIMATION_CONFIG),
                            syncMode: "design",
                            startDelayMs: Math.round((20 / 60) * 1000),
                            speed: 1,
                          },
                        })
                      }
                      className="rounded bg-violet-700 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-violet-800"
                    >
                      Original design
                    </button>
                  </div>
                  {activeTemplate.notes && (
                    <p className="mt-1.5 rounded border border-slate-200 bg-white/80 px-2 py-1 text-[10px] text-slate-600">
                      {activeTemplate.notes}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  {LOCKUP_TIERS.map((tier) => (
                    <div key={tier.xKey} className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text)]">{tier.label}</span>
                        <label className="flex items-center gap-1.5 text-[10px] text-[var(--muted)]">
                          Color
                          <input
                            type="color"
                            value={style[tier.colorKey] ?? tier.defaultColor}
                            onChange={(e) => patch({ [tier.colorKey]: e.target.value })}
                            aria-label={`${tier.label} color`}
                            className="h-6 w-7 cursor-pointer rounded border border-[var(--border)] bg-transparent"
                          />
                        </label>
                      </div>

                      <label className="block text-[10px] text-[var(--muted)]">
                        Font
                        <select
                          value={style[tier.fontKey] ?? ""}
                          onChange={(e) => patch({ [tier.fontKey]: e.target.value || undefined })}
                          aria-label={`${tier.label} font`}
                          className="mt-0.5 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] text-[var(--text)]"
                        >
                          <option value="">Template default</option>
                          {FONT_OPTIONS.map((font) => (
                            <option key={font.value} value={font.value}>{font.label}</option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-[10px] text-[var(--muted)]">
                        Size ({style[tier.sizeKey] ?? 100}%)
                        <input
                          type="range"
                          min={50}
                          max={180}
                          step={5}
                          value={style[tier.sizeKey] ?? 100}
                          onChange={(e) => patch({ [tier.sizeKey]: Number(e.target.value) })}
                          aria-label={`${tier.label} size`}
                          className="mt-0.5 w-full accent-[var(--accent)]"
                        />
                      </label>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[var(--muted)]">Alignment</span>
                        <div className="flex gap-1">
                          {([
                            ["left", AlignLeft],
                            ["center", AlignCenter],
                            ["right", AlignRight],
                          ] as const).map(([align, Icon]) => (
                            <button
                              key={align}
                              type="button"
                              onClick={() => patch({ [tier.alignmentKey]: align })}
                              aria-label={`${tier.label} align ${align}`}
                              className={`rounded border p-1 ${
                                (style[tier.alignmentKey] ?? tier.defaultAlignment) === align
                                  ? "border-violet-500 bg-violet-100 text-violet-700"
                                  : "border-[var(--border)] text-[var(--muted)]"
                              }`}
                            >
                              <Icon size={12} />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {([
                          ["X", tier.xKey, style[tier.xKey] ?? tier.defaultX],
                          ["Y", tier.yKey, style[tier.yKey] ?? tier.defaultY],
                        ] as const).map(([axis, key, value]) => (
                          <label key={axis} className="flex items-center gap-1 text-[10px] text-[var(--muted)]">
                            {axis}
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={value}
                              onChange={(e) =>
                                patch({ [key]: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                              }
                              aria-label={`${tier.label} ${axis} position`}
                              className="min-w-0 w-full rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-right text-[10px] text-[var(--text)]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeTemplate.wordLayout === "bottom-scatter" && (
              <details className="rounded-xl border border-violet-200 bg-violet-50/70 p-2.5">
                <summary className="cursor-pointer font-bold text-violet-800">
                  Expert scatter controls
                </summary>
                <p className="mt-1 text-[10px] leading-relaxed text-violet-700">
                  Keep every word in the lower band, clear of the usual face area.
                </p>
                <div className="mt-2 space-y-3">
                  {([
                    {
                      label: "Horizontal spread",
                      key: "scatterHorizontalSpread",
                      min: 50,
                      max: 90,
                      step: 2,
                      value: style.scatterHorizontalSpread ?? 86,
                      unit: "%",
                      help: "Spread words across more or less of the bottom width.",
                    },
                    {
                      label: "Bottom band height",
                      key: "scatterVerticalSpread",
                      min: 18,
                      max: 40,
                      step: 2,
                      value: style.scatterVerticalSpread ?? 28,
                      unit: "%",
                      help: "Adjust how deep the lower caption area is.",
                    },
                    {
                      label: "Word size variation",
                      key: "scatterSizeVariation",
                      min: 0,
                      max: 25,
                      step: 1,
                      value: style.scatterSizeVariation ?? 18,
                      unit: "%",
                      help: "Add a small amount of variation around the stepped word sizes.",
                    },
                    {
                      label: "Minimum font size",
                      key: "scatterMinFontSize",
                      min: 18,
                      max: 55,
                      step: 1,
                      value: style.scatterMinFontSize ?? 18,
                      unit: "px",
                      help: "Smallest word size in the scatter sequence.",
                    },
                    {
                      label: "Maximum font size",
                      key: "scatterMaxFontSize",
                      min: 18,
                      max: 55,
                      step: 1,
                      value: style.scatterMaxFontSize ?? 55,
                      unit: "px",
                      help: "Largest word size; only one word per step approaches this size.",
                    },
                    {
                      label: "Words per step",
                      key: "scatterGroupSize",
                      min: 3,
                      max: 4,
                      step: 1,
                      value: style.scatterGroupSize ?? 4,
                      unit: " words",
                      help: "Repeat a large-medium-small staircase every three or four words.",
                    },
                    {
                      label: "Color variation",
                      key: "scatterColorVariation",
                      min: 0,
                      max: 100,
                      step: 5,
                      value: style.scatterColorVariation ?? 35,
                      unit: "%",
                      help: "How often words use the accent color instead of the main text color.",
                    },
                    {
                      label: "Entrance distance",
                      key: "scatterMotionDistance",
                      min: 0,
                      max: 100,
                      step: 2,
                      value: style.scatterMotionDistance ?? 32,
                      unit: "px",
                      help: "Distance each word glides into its final position.",
                    },
                    {
                      label: "Entrance duration",
                      key: "scatterMotionDurationMs",
                      min: 180,
                      max: 800,
                      step: 20,
                      value: style.scatterMotionDurationMs ?? 420,
                      unit: "ms",
                      help: "Longer durations create a softer, slower entrance.",
                    },
                  ] as const).map((control) => (
                    <label key={control.key} className="block text-[10px] font-semibold text-slate-600">
                      <span title={control.help} className="flex items-center justify-between">
                        {control.label}
                        <span className="font-mono text-violet-700">{control.value}{control.unit}</span>
                      </span>
                      <input
                        type="range"
                        min={control.min}
                        max={control.max}
                        step={control.step}
                        value={control.value}
                        onChange={(e) => {
                          const value = Number(e.target.value);
                          if (control.key === "scatterMinFontSize") {
                            patch({ scatterMinFontSize: Math.min(value, style.scatterMaxFontSize ?? 55) });
                          } else if (control.key === "scatterMaxFontSize") {
                            patch({ scatterMaxFontSize: Math.max(value, style.scatterMinFontSize ?? 18) });
                          } else if (control.key === "scatterGroupSize") {
                            patch({ scatterGroupSize: value === 3 ? 3 : 4 });
                          } else if (control.key === "scatterColorVariation") {
                            patch({ scatterColorVariation: value });
                          } else {
                            patch({ [control.key]: value });
                          }
                        }}
                        aria-label={control.label}
                        className="mt-1 w-full accent-violet-600"
                      />
                    </label>
                  ))}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[10px] font-semibold text-slate-600">
                      Main color
                      <input
                        type="color"
                        value={style.color}
                        onChange={(e) => patch({ color: e.target.value })}
                        aria-label="Scatter main color"
                        className="mt-1 h-8 w-full cursor-pointer rounded border border-violet-200 bg-transparent"
                      />
                    </label>
                    <label className="text-[10px] font-semibold text-slate-600">
                      Accent color
                      <input
                        type="color"
                        value={style.activeWordColor}
                        onChange={(e) => patch({ activeWordColor: e.target.value })}
                        aria-label="Scatter accent color"
                        className="mt-1 h-8 w-full cursor-pointer rounded border border-violet-200 bg-transparent"
                      />
                    </label>
                  </div>
                </div>
              </details>
            )}

            <section className="space-y-2 border-b border-slate-200 pb-3 ">
              <label className="block">
                <span className="text-slate-500">Font Family</span>
                <select
                  value={style.fontFamily}
                  onChange={(e) => patch({ fontFamily: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-1.5 "
                >
                  {FONT_OPTIONS.map((font) => (
                    <option key={font.value} value={font.value}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </label>

              {activeTemplate.wordLayout !== "bottom-scatter" && (() => {
                const sizePct = style.textSizePercent ?? DEFAULT_TEXT_SIZE_PERCENT;
                const resolvedPx = computeResponsiveFontSize({
                  frameWidth: videoWidth,
                  frameHeight: videoHeight,
                  textSizePercent: sizePct,
                });
                return (
                  <div className="space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700">
                        Text size{" "}
                        <span className="font-mono text-[11px] text-slate-500">
                          ({sizePct}% • {resolvedPx} px)
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => patch({ textSizePercent: DEFAULT_TEXT_SIZE_PERCENT })}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:border-emerald-500"
                        title="Reset text size to Normal (100%)"
                      >
                        <RotateCcw size={10} /> Reset size
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {TEXT_SIZE_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => patch({ textSizePercent: preset.percent })}
                          className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors ${
                            sizePct === preset.percent
                              ? "border-emerald-700 bg-emerald-700 text-white"
                              : "border-slate-200 bg-white text-slate-700 hover:border-emerald-500"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={200}
                      step={5}
                      value={sizePct}
                      aria-label="Text size percentage"
                      onChange={(e) => patch({ textSizePercent: Number(e.target.value) })}
                      className="w-full accent-emerald-700"
                    />
                  </div>
                );
              })()}

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Words / line ({style.maxWordsPerLine})</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={style.maxWordsPerLine}
                  onChange={(e) => patch({ maxWordsPerLine: Number(e.target.value) })}
                  className="w-32 accent-emerald-500"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Small text size ({style.smallTextScale ?? 100}%)</span>
                <input
                  type="range"
                  min={60}
                  max={220}
                  step={5}
                  value={style.smallTextScale ?? 100}
                  onChange={(e) => patch({ smallTextScale: Number(e.target.value) })}
                  className="w-32 accent-emerald-500"
                />
              </div>

              {onResegmentByWordCount && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Words / caption ({style.wordsPerCaption ?? 5})</span>
                  <input
                    type="range"
                    min={2}
                    max={10}
                    step={1}
                    value={style.wordsPerCaption ?? 5}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      patch({ wordsPerCaption: val });
                      onResegmentByWordCount(val);
                    }}
                    className="w-32 accent-emerald-500"
                  />
                </div>
              )}
            </section>

            <section className="space-y-2 border-b border-slate-200 pb-3 ">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Styles</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => patch({ uppercase: !style.uppercase })}
                    className={`rounded border px-2 py-1 font-semibold ${
                      style.uppercase ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 "
                    }`}
                  >
                    TT
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ bold: !style.bold })}
                    className={`rounded border px-2 py-1 font-bold ${
                      style.bold ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 "
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ italic: !style.italic })}
                    className={`rounded border px-2 py-1 italic ${
                      style.italic ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 "
                    }`}
                  >
                    I
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500">Alignment</span>
                <div className="flex gap-1">
                  {(
                    [
                      ["left", AlignLeft],
                      ["center", AlignCenter],
                      ["right", AlignRight],
                    ] as Array<[CaptionAlignment, typeof AlignLeft]>
                  ).map(([align, Icon]) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => patch({ alignment: align })}
                      className={`rounded border p-1 ${
                        style.alignment === align ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 "
                      }`}
                    >
                      <Icon size={13} />
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="space-y-2 border-b border-slate-200 pb-3 ">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Position</span>
                <div className="flex gap-1">
                  {(["top", "middle", "bottom"] as CaptionPosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setPresetPosition(pos)}
                      className={`rounded border px-1.5 py-0.5 capitalize text-[10px] ${
                        style.position === pos ? "border-emerald-500 bg-emerald-500/20 text-emerald-600" : "border-slate-200 "
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  <span className="text-[10px] text-slate-500">X (%)</span>
                  <input
                    type="number"
                    min={10}
                    max={90}
                    value={style.positionX}
                    onChange={(e) => patch({ positionX: Math.max(10, Math.min(90, Number(e.target.value) || 50)) })}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-transparent px-2 py-1 font-mono "
                  />
                </label>
                <label>
                  <span className="text-[10px] text-slate-500">Y (%)</span>
                  <input
                    type="number"
                    min={8}
                    max={92}
                    value={style.positionY}
                    onChange={(e) => patch({ positionY: Math.max(8, Math.min(92, Number(e.target.value) || 82)) })}
                    className="mt-0.5 w-full rounded border border-slate-200 bg-transparent px-2 py-1 font-mono "
                  />
                </label>
              </div>
            </section>

            <section className="space-y-2 border-b border-slate-200 pb-3 ">
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={style.color}
                  onChange={(e) => patch({ color: e.target.value })}
                  className="h-7 w-8 cursor-pointer rounded border border-slate-200 bg-transparent "
                />
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => patch({ color: swatch })}
                    className={`h-5 w-5 rounded-full border ${
                      style.color.toUpperCase() === swatch ? "ring-2 ring-emerald-500" : ""
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500">Highlight / Accent</span>
                <input
                  type="color"
                  value={style.activeWordColor}
                  onChange={(e) => patch({ activeWordColor: e.target.value })}
                  className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent "
                />
              </div>

              <Toggle
                checked={style.autoEmphasis}
                onChange={(v) => patch({ autoEmphasis: v })}
                label="Auto-emphasis"
                helperText="Highlight numbers, names & strong words"
                tooltip="Automatically highlights key words in the accent color"
              />
            </section>

            <section className="space-y-2">
              <Toggle
                checked={style.animationEnabled}
                onChange={(v) => patch({ animationEnabled: v })}
                label={`Animation (${activeTemplate.animation.type})`}
              />
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Speed ({style.animationSpeed.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={style.animationSpeed}
                  onChange={(e) => patch({ animationSpeed: Number(e.target.value) })}
                  className="w-28 accent-[var(--accent)]"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--muted)]">Intensity ({style.animationIntensity.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={style.animationIntensity}
                  onChange={(e) => patch({ animationIntensity: Number(e.target.value) })}
                  className="w-28 accent-[var(--accent)]"
                />
              </div>
              <Toggle
                checked={style.background}
                onChange={(v) => patch({ background: v })}
                label="Background box"
              />
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
