import type { CaptionLine, WordTiming } from "./types";

const VARIANT_NORM: Record<string, string> = {
  hay: "hai",
  hy: "hai",
  nahin: "nahi",
  nhi: "nahi",
  me: "mein",
  main: "mein",
  kia: "kya",
  kyu: "kyun",
  thik: "theek",
  achha: "acha",
  bohot: "bohat",
  yeh: "ye",
  woh: "wo",
  hun: "hoon",
  hn: "hoon",
};

function normWord(raw: string): string {
  const clean = raw.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return VARIANT_NORM[clean] ?? clean;
}

function substitutionCost(a: string, b: string): number {
  const na = normWord(a);
  const nb = normWord(b);
  if (!na || !nb) return 1.0;
  if (na === nb) return 0;
  if (na.slice(0, 3) === nb.slice(0, 3) && na.length >= 3 && nb.length >= 3) return 0.35;
  if (Math.abs(na.length - nb.length) <= 1 && na[0] === nb[0]) return 0.6;
  return 1.0;
}

function distributeInWindow(tokens: string[], start: number, end: number): WordTiming[] {
  if (!tokens.length) return [];
  const safeStart = Math.max(0, start);
  const safeEnd = Math.max(safeStart + 0.05 * tokens.length, end);
  const totalChars = Math.max(1, tokens.reduce((sum, t) => sum + Math.max(1, t.length), 0));
  const dur = safeEnd - safeStart;
  let cursor = safeStart;
  return tokens.map((text, idx) => {
    const share = Math.max(1, text.length) / totalChars;
    const wEnd = idx === tokens.length - 1 ? safeEnd : Math.min(safeEnd, cursor + dur * share);
    const out: WordTiming = {
      text,
      start: Number(cursor.toFixed(3)),
      end: Number(Math.max(cursor + 0.02, wEnd).toFixed(3)),
    };
    cursor = out.end;
    return out;
  });
}

/**
 * Map cleaned/transliterated words back onto original Whisper word timestamps using
 * dynamic-programming alignment, interpolating unmatched gaps proportionally inside [segStart, segEnd].
 */
export function alignCleanedWordsDP(
  cleanedText: string,
  originalWords: WordTiming[] | undefined,
  segStart: number,
  segEnd: number
): WordTiming[] {
  const cleanedTokens = cleanedText.trim().split(/\s+/).filter(Boolean);
  if (!cleanedTokens.length) return [];
  if (!originalWords || originalWords.length === 0) {
    return distributeInWindow(cleanedTokens, segStart, segEnd);
  }

  const m = cleanedTokens.length;
  const n = originalWords.length;

  // Fast path: identical count -> 1:1 timing preservation.
  if (m === n) {
    return cleanedTokens.map((text, idx) => ({
      text,
      start: originalWords[idx].start,
      end: originalWords[idx].end,
      emphasized: originalWords[idx].emphasized,
    }));
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  const back: Array<Array<"diag" | "up" | "left">> = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill("diag")
  );

  for (let i = 1; i <= m; i++) {
    dp[i][0] = i * 0.85;
    back[i][0] = "up";
  }
  for (let j = 1; j <= n; j++) {
    dp[0][j] = j * 0.85;
    back[0][j] = "left";
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const sub = dp[i - 1][j - 1] + substitutionCost(cleanedTokens[i - 1], originalWords[j - 1].text);
      const ins = dp[i - 1][j] + 0.85;
      const del = dp[i][j - 1] + 0.85;

      if (sub <= ins && sub <= del) {
        dp[i][j] = sub;
        back[i][j] = "diag";
      } else if (ins <= del) {
        dp[i][j] = ins;
        back[i][j] = "up";
      } else {
        dp[i][j] = del;
        back[i][j] = "left";
      }
    }
  }

  // Backtrace to find matched original index for each cleaned token.
  const matchedOrigIdx: Array<number | null> = Array(m).fill(null);
  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    const move = back[i][j];
    if (i > 0 && j > 0 && move === "diag") {
      matchedOrigIdx[i - 1] = j - 1;
      i -= 1;
      j -= 1;
    } else if (i > 0 && (j === 0 || move === "up")) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  // Assign matched timestamps and interpolate any unmatched runs between neighboring anchors.
  const result: WordTiming[] = Array(m);
  let idx = 0;
  while (idx < m) {
    const anchor = matchedOrigIdx[idx];
    if (anchor !== null) {
      result[idx] = {
        text: cleanedTokens[idx],
        start: originalWords[anchor].start,
        end: originalWords[anchor].end,
      };
      idx += 1;
      continue;
    }

    const runStart = idx;
    while (idx < m && matchedOrigIdx[idx] === null) idx += 1;
    const runEnd = idx; // exclusive

    const prevMatched = runStart > 0 ? result[runStart - 1] : null;
    const nextOrigAnchor = runEnd < m ? matchedOrigIdx[runEnd] : null;
    const gapStart = prevMatched ? prevMatched.end : segStart;
    const gapEnd =
      nextOrigAnchor !== null ? Math.max(gapStart + 0.05, originalWords[nextOrigAnchor].start) : segEnd;

    const interpolated = distributeInWindow(cleanedTokens.slice(runStart, runEnd), gapStart, gapEnd);
    for (let k = 0; k < interpolated.length; k++) {
      result[runStart + k] = interpolated[k];
    }
  }

  return result;
}

/**
 * Group word timings into display lines with at most `maxWordsPerLine` words per line.
 */
export function buildLinesFromWords(words: WordTiming[], maxWordsPerLine = 4): CaptionLine[] {
  const safeMax = Math.max(1, maxWordsPerLine);
  const lines: CaptionLine[] = [];
  for (let i = 0; i < words.length; i += safeMax) {
    lines.push({ words: words.slice(i, i + safeMax) });
  }
  return lines;
}

const EMPHASIS_WORDS = new Set([
  "never",
  "always",
  "must",
  "best",
  "free",
  "secret",
  "important",
  "warning",
  "stop",
  "bohat",
  "bilkul",
  "zaroor",
  "sirf",
  "sabse",
  "nahi",
  "kyun",
  "khatarnak",
  "zabardast",
]);

/**
 * Mark numbers, capitalized proper nouns/brands, and strong emphasis words.
 */
export function markAutoEmphasis(words: WordTiming[]): WordTiming[] {
  return words.map((w, idx) => {
    const clean = w.text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    const hasDigit = /\d/.test(clean);
    const isProper = idx > 0 && /^[A-Z][a-zA-Z]{2,}$/.test(clean);
    const isKeyword = EMPHASIS_WORDS.has(clean.toLowerCase());
    return {
      ...w,
      emphasized: Boolean(hasDigit || isProper || isKeyword),
    };
  });
}
