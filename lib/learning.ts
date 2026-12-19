export interface SavedCorrection {
  wrong: string;
  right: string;
  fullSentence: string;
  timestamp: number;
}

const KEY = "captionist.corrections.v1";

export function loadCorrections(): SavedCorrection[] {
  if (typeof window === "undefined") return [];
  try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as SavedCorrection[]; } catch { return []; }
}

export function saveCorrection(correction: SavedCorrection): SavedCorrection[] {
  if (typeof window === "undefined") return [];
  const next = [correction, ...loadCorrections()].slice(0, 500);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function exportJsonlCorrections(corrections: SavedCorrection[]): string {
  if (!corrections.length) return "";
  return corrections.map((item) => JSON.stringify({ wrong: item.wrong, right: item.right, text: item.fullSentence })).join("\n");
}
