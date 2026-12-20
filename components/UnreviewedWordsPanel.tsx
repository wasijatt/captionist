"use client";

import { useMemo, useState } from "react";
import { Check, Download, EyeOff, Sparkles } from "lucide-react";
import * as XLSX from "xlsx";
import type { CaptionSegment } from "@/lib/captions/types";
import { collectUnreviewedWords, type UserDictionaryEntry } from "@/lib/captions/lexicon";

const IGNORED_WORDS_KEY = "captionist-ignored-words";

export function loadIgnoredWords(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(IGNORED_WORDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function saveIgnoredWords(words: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(IGNORED_WORDS_KEY, JSON.stringify(words));
}

interface UnreviewedWordsPanelProps {
  captions: CaptionSegment[];
  userDictionary: UserDictionaryEntry[];
  ignoredWords: string[];
  onCorrectWord: (wrong: string, right: string) => void;
  onIgnoreWord: (word: string) => void;
  onJumpToSegment: (segmentId: string) => void;
}

export default function UnreviewedWordsPanel({
  captions,
  userDictionary,
  ignoredWords,
  onCorrectWord,
  onIgnoreWord,
  onJumpToSegment,
}: UnreviewedWordsPanelProps) {
  const [editingWord, setEditingWord] = useState<string | null>(null);
  const [correctionInput, setCorrectionInput] = useState("");

  const unreviewed = useMemo(
    () => collectUnreviewedWords(captions, userDictionary, ignoredWords),
    [captions, userDictionary, ignoredWords]
  );

  if (!captions.length || unreviewed.length === 0) return null;

  const exportForApproval = () => {
    const rows = unreviewed.map((item) => ({
      "Correct spelling": item.word,
      "Urdu Script": "",
      Meaning: "",
      Variants: "",
      "Safe to auto-replace?": "Yes",
      Status: "Not reviewed",
      "Your correction": "",
      Count: item.count,
      "Sample Context": item.sampleText,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "NewWords");
    XLSX.writeFile(wb, "Captionist_NewWords_For_Approval.xlsx");
  };

  return (
    <div className="panel p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles size={13} className="text-emerald-500" />
          <h3 className="font-bold">Unreviewed words ({unreviewed.length})</h3>
        </div>
        <button
          type="button"
          onClick={exportForApproval}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:border-emerald-500 dark:border-slate-700"
        >
          <Download size={12} /> Export for approval
        </button>
      </div>

      <div className="mt-2 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
        {unreviewed.slice(0, 30).map((item) => {
          const isEditing = editingWord === item.word;
          return (
            <div
              key={item.word}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-800 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => item.segmentIds[0] && onJumpToSegment(item.segmentIds[0])}
                title={`Appears in: "${item.sampleText}"`}
                className="font-medium underline decoration-dotted decoration-slate-400 underline-offset-4 hover:text-emerald-600"
              >
                {item.word}
              </button>
              <span className="rounded bg-slate-200/80 px-1 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                ×{item.count}
              </span>

              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (correctionInput.trim()) {
                      onCorrectWord(item.word, correctionInput.trim());
                    }
                    setEditingWord(null);
                    setCorrectionInput("");
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    autoFocus
                    value={correctionInput}
                    onChange={(e) => setCorrectionInput(e.target.value)}
                    placeholder="Right spelling"
                    className="w-24 rounded border border-emerald-500 bg-white px-1.5 py-0.5 text-[11px] dark:bg-zinc-950"
                  />
                  <button
                    type="submit"
                    aria-label="Save word correction"
                    className="rounded bg-emerald-500 p-0.5 text-slate-950"
                  >
                    <Check size={11} />
                  </button>
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWord(item.word);
                      setCorrectionInput(item.word);
                    }}
                    className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-500/25 dark:text-emerald-300"
                  >
                    Correct it
                  </button>
                  <button
                    type="button"
                    title="Ignore permanently"
                    aria-label={`Ignore ${item.word}`}
                    onClick={() => onIgnoreWord(item.word)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <EyeOff size={11} />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
