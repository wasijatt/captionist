"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, RotateCcw, Search, Sparkles, X } from "lucide-react";
import type { CaptionTemplate } from "@/lib/templates/schema";
import { detectSegmentScript, isTemplateCompatibleWithScript } from "@/lib/templates/perLine";

const RECENT_KEY = "captionist-recent-templates";

export function loadRecentTemplateIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function pushRecentTemplateId(id: string): string[] {
  const prev = loadRecentTemplateIds().filter((x) => x !== id);
  const next = [id, ...prev].slice(0, 8);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

type FilterCategory = "All" | "Extraordinary" | "Favorites" | "Recent";

interface LineTemplatePopoverProps {
  lineText: string;
  currentTemplateId: string | null | undefined;
  projectTemplateId: string;
  allTemplates: CaptionTemplate[];
  favoriteIds: string[];
  recentIds: string[];
  selectedCount: number;
  onUseForLine: (templateId: string) => void;
  onResetLine: () => void;
  onApplyToAll: (templateId: string) => void;
  onApplyToSelected: (templateId: string) => void;
  onClose: () => void;
}

export default function LineTemplatePopover({
  lineText,
  currentTemplateId,
  projectTemplateId,
  allTemplates,
  favoriteIds,
  recentIds,
  selectedCount,
  onUseForLine,
  onResetLine,
  onApplyToAll,
  onApplyToSelected,
  onClose,
}: LineTemplatePopoverProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FilterCategory>("All");
  const [pickedId, setPickedId] = useState<string>(currentTemplateId || projectTemplateId);

  const detectedScript = useMemo(() => detectSegmentScript(lineText), [lineText]);

  const filteredTemplates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTemplates.filter((tpl) => {
      if (category === "Extraordinary" && tpl.category !== "Extraordinary") return false;
      if (category === "Favorites" && !favoriteIds.includes(tpl.id)) return false;
      if (category === "Recent" && !recentIds.includes(tpl.id)) return false;
      if (q) {
        return (
          tpl.name.toLowerCase().includes(q) ||
          tpl.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allTemplates, category, favoriteIds, recentIds, query]);

  const pickedTemplate = useMemo(
    () => allTemplates.find((t) => t.id === pickedId) ?? allTemplates[0],
    [allTemplates, pickedId]
  );

  const previewSnippet = useMemo(() => {
    const words = lineText.trim().split(/\s+/).filter(Boolean);
    return words.slice(0, 5).join(" ") || "Sample caption text";
  }, [lineText]);

  const pickedCompatible = pickedTemplate
    ? isTemplateCompatibleWithScript(pickedTemplate, detectedScript)
    : true;

  return (
    <div
      className="mt-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-lg"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Sparkles size={13} className="text-emerald-700" />
          <span>Line template</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close template popover"
          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
        >
          <X size={14} />
        </button>
      </div>

      <div className="relative mb-2">
        <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search templates..."
          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1 pl-7 pr-2 text-xs text-slate-800 outline-none focus:border-emerald-600"
        />
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {(["All", "Extraordinary", "Favorites", "Recent"] as FilterCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              category === cat
                ? "bg-emerald-700 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid max-h-44 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
        {filteredTemplates.map((tpl) => {
          const isPicked = tpl.id === pickedId;
          const isLineActive = tpl.id === (currentTemplateId || projectTemplateId);
          const compatible = isTemplateCompatibleWithScript(tpl, detectedScript);
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setPickedId(tpl.id)}
              className={`flex flex-col items-start rounded-lg border p-1.5 text-left transition-colors ${
                isPicked
                  ? "border-emerald-600 bg-emerald-50/70"
                  : "border-slate-200 bg-slate-50/60 hover:border-slate-300"
              }`}
            >
              <div className="mb-1 flex w-full items-center justify-between gap-1">
                <span className="truncate text-[10px] font-semibold text-slate-800">
                  {tpl.name}
                </span>
                {isLineActive && <Check size={11} className="shrink-0 text-emerald-700" />}
              </div>
              <div
                className="flex h-9 w-full items-center justify-center overflow-hidden rounded bg-slate-900 px-1.5 text-center"
                dir={tpl.rtl ? "rtl" : "ltr"}
              >
                <span
                  className="truncate text-[11px]"
                  style={{
                    fontFamily: `"${tpl.fontFamily}", "Poppins", "Noto Sans", sans-serif`,
                    fontWeight: tpl.fontWeight,
                    color: tpl.colors.text,
                    backgroundColor: tpl.backgroundEnabled ? tpl.colors.background : "transparent",
                    padding: tpl.backgroundEnabled ? "1px 4px" : undefined,
                    borderRadius: tpl.backgroundEnabled ? "3px" : undefined,
                    textShadow: `0 1px 2px ${tpl.colors.outline || "#000"}`,
                  }}
                >
                  {tpl.uppercase ? previewSnippet.toUpperCase() : previewSnippet}
                </span>
              </div>
              {!compatible && (
                <span className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-medium text-amber-700">
                  <AlertTriangle size={9} /> Script mismatch
                </span>
              )}
            </button>
          );
        })}
        {filteredTemplates.length === 0 && (
          <div className="col-span-2 py-4 text-center text-[11px] text-slate-400">
            No matching templates
          </div>
        )}
      </div>

      {!pickedCompatible && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
          <AlertTriangle size={12} className="shrink-0 text-amber-700" />
          <span>
            This template supports Latin text only; this line will fall back to a compatible template during rendering.
          </span>
        </div>
      )}

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2">
        <button
          type="button"
          onClick={() => pickedTemplate && onUseForLine(pickedTemplate.id)}
          className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
        >
          Use for this line
        </button>
        <button
          type="button"
          onClick={onResetLine}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
        >
          <RotateCcw size={10} /> Reset to default template
        </button>
        <button
          type="button"
          onClick={() => pickedTemplate && onApplyToAll(pickedTemplate.id)}
          className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
        >
          Apply to all lines
        </button>
        {selectedCount > 0 && (
          <button
            type="button"
            onClick={() => pickedTemplate && onApplyToSelected(pickedTemplate.id)}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Apply to selected lines ({selectedCount})
          </button>
        )}
      </div>
    </div>
  );
}
