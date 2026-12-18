"use client";

import { useRef, useState } from "react";
import { BookOpen, Download, Plus, Trash2, Upload, X } from "lucide-react";
import type { UserDictionaryEntry } from "@/lib/captions/lexicon";

const STORAGE_KEY = "captionist-user-dictionary";

export function loadUserDictionary(): UserDictionaryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is UserDictionaryEntry => Boolean(item?.wrong && item?.right))
      .map((item) => ({
        id: item.id ?? `${item.wrong}-${item.right}`,
        wrong: String(item.wrong).trim(),
        right: String(item.right).trim(),
      }));
  } catch {
    return [];
  }
}

export function saveUserDictionary(entries: UserDictionaryEntry[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

interface MyDictionaryModalProps {
  open: boolean;
  entries: UserDictionaryEntry[];
  onClose: () => void;
  onChange: (next: UserDictionaryEntry[]) => void;
}

export default function MyDictionaryModal({
  open,
  entries,
  onClose,
  onChange,
}: MyDictionaryModalProps) {
  const importRef = useRef<HTMLInputElement>(null);
  const [wrong, setWrong] = useState("");
  const [right, setRight] = useState("");
  const [importError, setImportError] = useState("");

  if (!open) return null;

  const addEntry = () => {
    const w = wrong.trim();
    const r = right.trim();
    if (!w || !r) return;
    const filtered = entries.filter((e) => e.wrong.toLowerCase() !== w.toLowerCase());
    const next = [{ id: `${Date.now()}`, wrong: w, right: r }, ...filtered];
    onChange(next);
    saveUserDictionary(next);
    setWrong("");
    setRight("");
  };

  const updateEntry = (index: number, patch: Partial<UserDictionaryEntry>) => {
    const next = entries.map((entry, idx) => (idx === index ? { ...entry, ...patch } : entry));
    onChange(next);
    saveUserDictionary(next);
  };

  const deleteEntry = (index: number) => {
    const next = entries.filter((_, idx) => idx !== index);
    onChange(next);
    saveUserDictionary(next);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "captionist-dictionary.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    setImportError("");
    try {
      const parsed = JSON.parse(await file.text());
      let imported: UserDictionaryEntry[] = [];
      if (Array.isArray(parsed)) {
        imported = parsed
          .filter((item) => item?.wrong && item?.right)
          .map((item, idx) => ({
            id: `imp-${Date.now()}-${idx}`,
            wrong: String(item.wrong).trim(),
            right: String(item.right).trim(),
          }));
      } else if (parsed && typeof parsed === "object") {
        imported = Object.entries(parsed).map(([w, r], idx) => ({
          id: `imp-${Date.now()}-${idx}`,
          wrong: String(w).trim(),
          right: String(r).trim(),
        }));
      }
      const merged = [...imported];
      for (const existing of entries) {
        if (!merged.some((m) => m.wrong.toLowerCase() === existing.wrong.toLowerCase())) {
          merged.push(existing);
        }
      }
      onChange(merged);
      saveUserDictionary(merged);
    } catch {
      setImportError("Invalid JSON file. Expected [{ wrong, right }] or { wrong: right }.");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="My dictionary"
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm"
    >
      <div className="panel w-full max-w-lg overflow-hidden p-5">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <BookOpen size={18} className="text-[var(--accent)]" />
            <h2 className="text-base font-bold">My dictionary</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dictionary"
            className="rounded-lg p-1.5 hover:bg-[var(--surface-2)]"
          >
            <X size={16} />
          </button>
        </div>

        <p className="mt-2.5 text-xs text-[var(--muted)]">
          Personal spelling overrides take priority over the built-in lexicon and are injected into the AI glossary.
        </p>

        <div className="mt-3 flex gap-2 text-xs">
          <input
            value={wrong}
            onChange={(e) => setWrong(e.target.value)}
            placeholder="Wrong (e.g. jiyada)"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1.5"
          />
          <input
            value={right}
            onChange={(e) => setRight(e.target.value)}
            placeholder="Right (e.g. ziyada)"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-transparent px-2.5 py-1.5"
          />
          <button
            type="button"
            onClick={addEntry}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary)] px-3 py-1.5 font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            <Plus size={13} /> Add
          </button>
        </div>

        {importError && <p className="mt-2 text-xs text-[var(--danger)]">{importError}</p>}

        <div className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1 text-xs">
          {entries.length === 0 ? (
            <p className="py-8 text-center text-[var(--muted)]">
              No custom rules yet. Add one above or edit a word in the caption list.
            </p>
          ) : (
            entries.map((entry, idx) => (
              <div
                key={entry.id ?? `${entry.wrong}-${idx}`}
                className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2"
              >
                <input
                  value={entry.wrong}
                  onChange={(e) => updateEntry(idx, { wrong: e.target.value })}
                  aria-label="Wrong spelling"
                  className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1"
                />
                <span className="text-[var(--muted)]">→</span>
                <input
                  value={entry.right}
                  onChange={(e) => updateEntry(idx, { right: e.target.value })}
                  aria-label="Correct spelling"
                  className="min-w-0 flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 font-semibold"
                />
                <button
                  type="button"
                  onClick={() => deleteEntry(idx)}
                  aria-label="Delete rule"
                  className="rounded p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs">
          <div className="flex gap-2">
            <input
              ref={importRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImport(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-semibold"
            >
              <Upload size={13} /> Import JSON
            </button>
            <button
              type="button"
              onClick={exportJson}
              disabled={!entries.length}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-semibold disabled:opacity-40"
            >
              <Download size={13} /> Export JSON
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[var(--primary)] px-3.5 py-1.5 font-semibold text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
