import fs from "node:fs";
import { isLatinScriptOnly, looksLikeEnglishTranslation } from "../../lib/captions/transliteration";
import { applyCanonicalLexicon, BUILTIN_ROMAN_URDU_LEXICON } from "../../lib/captions/lexicon";

const ROMAN_URDU_VARIANTS: Record<string, string> = {
  hay: "hai",
  hy: "hai",
  nahin: "nahi",
  nhi: "nahi",
  nahee: "nahi",
  me: "mein",
  main: "mein",
  kia: "kya",
  kyu: "kyun",
  kyunki: "kyunke",
  thik: "theek",
  achha: "acha",
  bohot: "bohat",
  yeh: "ye",
  woh: "wo",
  hun: "hoon",
  hn: "hoon",
};

export function normalizeRomanUrduTokens(tokens: string[]): string[] {
  return tokens.map((token) => ROMAN_URDU_VARIANTS[token] ?? token);
}

export function stripSrt(text: string): string {
  return text
    .replace(/^\d+\s*$/gm, "")
    .replace(/^\d{2}:\d{2}:\d{2}[,.]\d{3}\s-->.*$/gm, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}'\-]+/gu, " ")
    .trim()
    .toLowerCase();
}

export function computeCanonicalSpellingAccuracy(hypothesisText: string): number {
  const tokens = stripSrt(hypothesisText).split(/\s+/).filter(Boolean);
  if (!tokens.length) return 1;
  let canonicalCount = 0;
  for (const token of tokens) {
    const fixed = applyCanonicalLexicon(token, BUILTIN_ROMAN_URDU_LEXICON);
    if (fixed.toLowerCase() === token.toLowerCase()) {
      canonicalCount += 1;
    }
  }
  return Number((canonicalCount / tokens.length).toFixed(4));
}

export function computeWer(referenceText: string, hypothesisText: string, normalizeRomanUrdu = true) {
  const rawRef = stripSrt(referenceText).split(/\s+/).filter(Boolean);
  const rawHyp = stripSrt(hypothesisText).split(/\s+/).filter(Boolean);
  const reference = normalizeRomanUrdu ? normalizeRomanUrduTokens(rawRef) : rawRef;
  const hypothesis = normalizeRomanUrdu ? normalizeRomanUrduTokens(rawHyp) : rawHyp;

  const row = Array(hypothesis.length + 1)
    .fill(0)
    .map((_, i) =>
      Array(reference.length + 1)
        .fill(0)
        .map((__, j) => (i === 0 ? j : j === 0 ? i : 0))
    );
  for (let i = 1; i <= hypothesis.length; i++) {
    for (let j = 1; j <= reference.length; j++) {
      row[i][j] = Math.min(
        row[i - 1][j] + 1,
        row[i][j - 1] + 1,
        row[i - 1][j - 1] + (hypothesis[i - 1] === reference[j - 1] ? 0 : 1)
      );
    }
  }
  const distance = row[hypothesis.length][reference.length];
  const wer = reference.length ? distance / reference.length : 0;
  const canonicalSpellingAccuracy = computeCanonicalSpellingAccuracy(hypothesisText);

  return {
    referenceWords: reference.length,
    hypothesisWords: hypothesis.length,
    levenshteinDistance: distance,
    wer: Number(wer.toFixed(4)),
    canonicalSpellingAccuracy,
  };
}

export function evaluateLanguageErrors(text: string, language: "roman-urdu" | "hinglish") {
  const blocks = text.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
  const segmentTexts = blocks.map((block) =>
    block.split(/\r?\n/).filter((line) => !/^\d+$/.test(line.trim()) && !/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(line)).join(" ").trim()
  ).filter(Boolean);
  const invalid = segmentTexts.filter((segment) => !isLatinScriptOnly(segment) || looksLikeEnglishTranslation(segment));
  return {
    language,
    segments: segmentTexts.length,
    wrongLanguageSegments: invalid.length,
    wrongLanguagePercent: segmentTexts.length ? Number((invalid.length * 100 / segmentTexts.length).toFixed(2)) : 0,
  };
}

if (typeof process !== "undefined" && process.argv[1]?.endsWith("wer.ts")) {
  const args = process.argv.slice(2);
  const value = (name: string) => {
    const index = args.indexOf(name);
    return index >= 0 ? args[index + 1] : undefined;
  };
  const referencePath = value("--reference");
  const hypothesisPath = value("--hypothesis");
  const mode = value("--normalize") ?? "roman-urdu";
  if (!referencePath) {
    console.log("Usage: npm run eval:wer -- --reference reference.srt [--hypothesis hypothesis.srt] [--normalize roman-urdu|none]");
    process.exit(0);
  }
  const ref = fs.readFileSync(referencePath, "utf8");
  const hyp = hypothesisPath ? fs.readFileSync(hypothesisPath, "utf8") : "";
  console.log(JSON.stringify(computeWer(ref, hyp, mode !== "none"), null, 2));
}
