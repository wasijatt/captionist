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
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import type { CaptionAlignment, CaptionPosition, CaptionStyle } from "@/lib/captions/types";
import type { CaptionTemplate } from "@/lib/templates/schema";
import { templateToCaptionStyle } from "@/lib/templates/schema";
import { BUILTIN_TEMPLATES } from "@/lib/templates/registry";
import LottieTemplatePreview from "./LottieTemplatePreview";

interface CaptionDesignPanelProps {
  activeTemplate: CaptionTemplate;
  customTemplates: CaptionTemplate[];
  favoriteIds: string[];
  featuredIds: string[];
  style: CaptionStyle;
  sampleText: string;
  onSelectTemplate: (template: CaptionTemplate) => void;
  onResetToTemplate: () => void;
  onSaveCustomTemplate: (name: string) => void;
  onDuplicateTemplate: (template: CaptionTemplate) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onToggleFeatured: (id: string) => void;
  onResegmentByWordCount?: (wordsPerCaption: number) => void;
  onChange: (next: CaptionStyle) => void;
}

const FONT_OPTIONS = [
  { value: "Poppins", label: "Poppins (Creator)" },
  { value: "Noto Sans", label: "Noto Sans (Clean)" },
  { value: "Bebas Neue", label: "Bebas Neue (Reels Bold)" },
  { value: "Noto Sans Arabic", label: "Noto Sans Arabic (Urdu)" },
  { value: "Noto Sans Devanagari", label: "Noto Sans Devanagari (Hindi)" },
];

const CATEGORIES = ["All", "Extraordinary", "Featured", "Favorites", "Bold", "Creator", "Minimal", "Kinetic", "Social", "Urdu & Roman"] as const;
const COLOR_SWATCHES = ["#FFFFFF", "#FACC15", "#4ADE80", "#22D3EE", "#FB7185", "#000000"];

export default function CaptionDesignPanel({
  activeTemplate,
  customTemplates,
  favoriteIds,
  featuredIds,
  style,
  sampleText,
  onSelectTemplate,
  onResetToTemplate,
  onSaveCustomTemplate,
  onDuplicateTemplate,
  onDeleteCustomTemplate,
  onToggleFavorite,
  onToggleFeatured,
  onResegmentByWordCount,
  onChange,
}: CaptionDesignPanelProps) {
  const [tab, setTab] = useState<"templates" | "customize">("templates");
  const [search, setSearch] = useState("");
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
      if (category === "Favorites") return favoriteIds.includes(t.id);
      if (category === "Featured") return t.featured || featuredIds.includes(t.id);
      if (category !== "All") return t.category === category;
      return true;
    });
  }, [allTemplates, search, category, favoriteIds, featuredIds]);

  const setPresetPosition = (position: CaptionPosition) => {
    const y = position === "top" ? 14 : position === "middle" ? 50 : 82;
    patch({ position, positionY: y });
  };

  const previewSnippet = useMemo(() => {
    const words = sampleText.trim().split(/\s+/).filter(Boolean).slice(0, 4);
    return words.length ? words.join(" ") : "meri web kafi had";
  }, [sampleText]);

  return (
    <aside className="panel flex h-full flex-col overflow-hidden">
      <div className="flex border-b border-slate-200 px-3 pt-2 text-xs font-bold dark:border-slate-800">
        <button
          type="button"
          onClick={() => setTab("templates")}
          className={`border-b-2 px-3 py-2 ${
            tab === "templates"
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400"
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
              ? "border-emerald-500 text-emerald-600 dark:text-emerald-400"
              : "border-transparent text-slate-500"
          }`}
        >
          Customize
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {tab === "templates" ? (
          <>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search 22+ templates..."
                className="w-full rounded-lg border border-slate-200 bg-transparent py-1.5 pl-8 pr-2 dark:border-slate-700"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    category === cat
                      ? cat === "Extraordinary"
                        ? "border-[#F5C26B] bg-[#F5C26B] text-[#241606]"
                        : "border-emerald-500 bg-emerald-500 text-slate-950"
                      : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              {filteredTemplates.map((tpl) => {
                const isSelected = tpl.id === activeTemplate.id;
                const isFav = favoriteIds.includes(tpl.id);
                const isFeat = tpl.featured || featuredIds.includes(tpl.id);
                const isCustom = customTemplates.some((c) => c.id === tpl.id);
                const thumbText = tpl.rtl ? "میری ویب کافی حد تک" : tpl.uppercase ? previewSnippet.toUpperCase() : previewSnippet;

                return (
                  <div
                    key={tpl.id}
                    onClick={() => onSelectTemplate(tpl)}
                    className={`group cursor-pointer rounded-xl border p-2 transition-all ${
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-slate-200 hover:border-emerald-400 dark:border-slate-800"
                    }`}
                  >
                    {/* Live thumbnail with user's own text */}
                    <div className="mb-1.5 grid h-14 place-items-center overflow-hidden rounded-lg bg-slate-950 px-1.5 text-center">
                      {tpl.raw ? (
                        <LottieTemplatePreview
                          raw={tpl.raw}
                          text={previewSnippet}
                          captionStyle={templateToCaptionStyle(tpl)}
                          templateFontSize={tpl.fontSize}
                          fixedText={tpl.fixedText}
                          templateFontFamily={tpl.fontFamily}
                          thumbnail
                          loop
                          className="h-full w-full"
                        />
                      ) : (
                      <span
                        dir={tpl.rtl ? "rtl" : "ltr"}
                        style={{
                          fontFamily: `"${tpl.fontFamily}", "Poppins", "Noto Sans", "Noto Sans Arabic", sans-serif`,
                          fontWeight: tpl.fontWeight,
                          color: tpl.colors.text,
                          backgroundColor: tpl.backgroundEnabled ? tpl.colors.background : "transparent",
                          padding: tpl.backgroundEnabled ? "2px 6px" : undefined,
                          borderRadius: tpl.backgroundEnabled ? "4px" : undefined,
                          textShadow: !tpl.backgroundEnabled ? `0 1px 3px ${tpl.colors.outline}` : undefined,
                        }}
                        className="line-clamp-1 text-[11px]"
                      >
                        {thumbText}{" "}
                        <span style={{ color: tpl.colors.highlight }}>
                          {tpl.rtl ? "بہتر" : tpl.uppercase ? "NOW" : "hai"}
                        </span>
                      </span>
                      )}
                    </div>

                    <div className="flex items-start justify-between gap-1">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-bold">{tpl.name}</p>
                        <p className="truncate text-[10px] text-slate-500">{tpl.category}</p>
                        {tpl.category === "Extraordinary" && (
                          <span className="mt-1 inline-flex rounded-full border border-[#F5C26B]/40 bg-[#F5C26B]/10 px-1.5 py-0.5 text-[8px] font-bold text-[#B7791F]">
                            Extraordinary
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          title="Favorite"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(tpl.id);
                          }}
                          className={`p-0.5 ${isFav ? "text-rose-500" : "text-slate-400 hover:text-rose-400"}`}
                        >
                          <Heart size={11} fill={isFav ? "currentColor" : "none"} />
                        </button>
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
                    </div>

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
                      {tpl.exportsViaCanvas ? (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-600 dark:text-amber-300">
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

            <div className="flex gap-1.5 border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <input
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Save current as template..."
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-transparent px-2 py-1 dark:border-slate-700"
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
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {activeTemplate.name}
              </span>
              <button
                type="button"
                onClick={onResetToTemplate}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] hover:border-emerald-500 dark:border-slate-700"
              >
                <RotateCcw size={11} /> Reset
              </button>
            </div>

            <section className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <label className="block">
                <span className="text-slate-500">Font Family</span>
                <select
                  value={style.fontFamily}
                  onChange={(e) => patch({ fontFamily: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-transparent p-1.5 dark:border-slate-700"
                >
                  {FONT_OPTIONS.map((font) => (
                    <option key={font.value} value={font.value}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Size ({style.fontSize}px)</span>
                <input
                  type="range"
                  min={24}
                  max={84}
                  step={2}
                  value={style.fontSize}
                  onChange={(e) => patch({ fontSize: Number(e.target.value) })}
                  className="w-32 accent-emerald-500"
                />
              </div>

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

            <section className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Styles</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => patch({ uppercase: !style.uppercase })}
                    className={`rounded border px-2 py-1 font-semibold ${
                      style.uppercase ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    TT
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ bold: !style.bold })}
                    className={`rounded border px-2 py-1 font-bold ${
                      style.bold ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 dark:border-slate-700"
                    }`}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ italic: !style.italic })}
                    className={`rounded border px-2 py-1 italic ${
                      style.italic ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 dark:border-slate-700"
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
                        style.alignment === align ? "border-emerald-500 bg-emerald-500 text-slate-950" : "border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      <Icon size={13} />
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Position</span>
                <div className="flex gap-1">
                  {(["top", "middle", "bottom"] as CaptionPosition[]).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setPresetPosition(pos)}
                      className={`rounded border px-1.5 py-0.5 capitalize text-[10px] ${
                        style.position === pos ? "border-emerald-500 bg-emerald-500/20 text-emerald-600" : "border-slate-200 dark:border-slate-700"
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
                    className="mt-0.5 w-full rounded border border-slate-200 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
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
                    className="mt-0.5 w-full rounded border border-slate-200 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
                  />
                </label>
              </div>
            </section>

            <section className="space-y-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={style.color}
                  onChange={(e) => patch({ color: e.target.value })}
                  className="h-7 w-8 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-slate-700"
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
                  className="h-6 w-8 cursor-pointer rounded border border-slate-200 bg-transparent dark:border-slate-700"
                />
              </div>

              <label className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Sparkles size={12} className="text-amber-400" /> Auto-emphasis
                </span>
                <input
                  type="checkbox"
                  checked={style.autoEmphasis}
                  onChange={(e) => patch({ autoEmphasis: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Animation ({activeTemplate.animation.type})</span>
                <input
                  type="checkbox"
                  checked={style.animationEnabled}
                  onChange={(e) => patch({ animationEnabled: e.target.checked })}
                  className="accent-emerald-500"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Speed ({style.animationSpeed.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={style.animationSpeed}
                  onChange={(e) => patch({ animationSpeed: Number(e.target.value) })}
                  className="w-28 accent-emerald-500"
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Intensity ({style.animationIntensity.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={style.animationIntensity}
                  onChange={(e) => patch({ animationIntensity: Number(e.target.value) })}
                  className="w-28 accent-emerald-500"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-slate-500">Background box</span>
                <input
                  type="checkbox"
                  checked={style.background}
                  onChange={(e) => patch({ background: e.target.checked })}
                  className="accent-emerald-500"
                />
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
