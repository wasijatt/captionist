import fs from "node:fs";
import path from "node:path";
import { applyCanonicalLexicon, BUILTIN_HINGLISH_LEXICON, BUILTIN_ROMAN_URDU_LEXICON } from "../../lib/captions/lexicon";

interface GoldenRef {
  text: string;
  language: "hinglish" | "roman-urdu";
  words?: Array<{ text: string; start: number; end: number }>;
  notes?: string;
}

interface ClipResult {
  id: string;
  wer: number;
  cer: number;
  englishWordAccuracy: number;
  canonicalSpellingRate: number;
  missingWordRate: number;
  extraWordRate: number;
  referenceWords: number;
  hypothesisWords: number;
}

function strip(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function canonicalize(tokens: string[], language: GoldenRef["language"]): string[] {
  const lexicon = language === "roman-urdu" ? BUILTIN_ROMAN_URDU_LEXICON : BUILTIN_HINGLISH_LEXICON;
  return tokens.map((token) => applyCanonicalLexicon(token, lexicon).toLowerCase());
}

export function editDistance(a: string[], b: string[]): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[b.length];
}

function levenshteinChars(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[b.length];
}

function classifyEnglishAccuracy(ref: string[], hyp: string[]): number {
  const english = ref.filter((word) => /^[a-z][a-z0-9'*+-]*$/i.test(word) && /(?:[bcdfghjklmnpqrstvwxyz]{2,}|[a-z]{5,})/i.test(word));
  if (!english.length) return 1;
  const hypSet = new Set(hyp);
  return english.filter((word) => hypSet.has(word)).length / english.length;
}

function wordAlignmentCounts(ref: string[], hyp: string[]) {
  const m = hyp.length;
  const n = ref.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (hyp[i - 1] === ref[j - 1] ? 0 : 1));
    }
  }
  let i = m;
  let j = n;
  let missing = 0;
  let extra = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && hyp[i - 1] === ref[j - 1]) { i--; j--; }
    else if (j > 0 && (i === 0 || dp[i][j - 1] + 1 === dp[i][j])) { j--; missing++; }
    else { i--; extra++; }
  }
  return { missing: missing / Math.max(1, ref.length), extra: extra / Math.max(1, ref.length) };
}

export function evaluateHypothesis(refText: string, hypText: string, language: GoldenRef["language"]): Omit<ClipResult, "id"> {
  const rawRef = strip(refText);
  const rawHyp = strip(hypText);
  const ref = canonicalize(rawRef, language);
  const hyp = canonicalize(rawHyp, language);
  const distance = editDistance(hyp, ref);
  const alignment = wordAlignmentCounts(ref, hyp);
  const refChars = rawRef.join(" ");
  const hypChars = rawHyp.join(" ");
  const cer = refChars.length ? levenshteinChars(hypChars, refChars) / refChars.length : 0;
  const lexicon = language === "roman-urdu" ? BUILTIN_ROMAN_URDU_LEXICON : BUILTIN_HINGLISH_LEXICON;
  const canonical = rawHyp.filter((word) => applyCanonicalLexicon(word, lexicon).toLowerCase() === word.toLowerCase()).length;
  return {
    wer: Number((distance / Math.max(1, ref.length)).toFixed(4)),
    cer: Number(cer.toFixed(4)),
    englishWordAccuracy: Number(classifyEnglishAccuracy(ref, hyp).toFixed(4)),
    canonicalSpellingRate: Number((rawHyp.length ? canonical / rawHyp.length : 1).toFixed(4)),
    missingWordRate: Number(alignment.missing.toFixed(4)),
    extraWordRate: Number(alignment.extra.toFixed(4)),
    referenceWords: ref.length,
    hypothesisWords: hyp.length,
  };
}

export function runEval(configName = "current") {
  const root = process.cwd();
  const refsDir = path.join(root, "eval", "refs");
  const clipsDir = path.join(root, "eval", "clips");
  const resultsDir = path.join(root, "eval", "results");
  fs.mkdirSync(resultsDir, { recursive: true });
  const refs = fs.existsSync(refsDir) ? fs.readdirSync(refsDir).filter((f) => f.endsWith(".json")) : [];
  const clipResults: ClipResult[] = [];

  for (const refFile of refs) {
    const id = path.basename(refFile, ".json");
    const ref = JSON.parse(fs.readFileSync(path.join(refsDir, refFile), "utf8")) as GoldenRef;
    const hypothesisFile = path.join(clipsDir, `${id}.hypothesis.txt`);
    if (!fs.existsSync(hypothesisFile)) continue;
    const hypText = fs.readFileSync(hypothesisFile, "utf8");
    clipResults.push({ id, ...evaluateHypothesis(ref.text, hypText, ref.language) });
  }

  const mean = (key: keyof Omit<ClipResult, "id">) => clipResults.length
    ? clipResults.reduce((sum, r) => sum + Number(r[key]), 0) / clipResults.length
    : 0;
  const overall = {
    clips: clipResults.length,
    wer: Number(mean("wer").toFixed(4)),
    cer: Number(mean("cer").toFixed(4)),
    englishWordAccuracy: Number(mean("englishWordAccuracy").toFixed(4)),
    canonicalSpellingRate: Number(mean("canonicalSpellingRate").toFixed(4)),
    missingWordRate: Number(mean("missingWordRate").toFixed(4)),
    extraWordRate: Number(mean("extraWordRate").toFixed(4)),
  };
  const date = new Date().toISOString().slice(0, 10);
  const output = { date, config: configName, overall, clips: clipResults };
  const outPath = path.join(resultsDir, `${date}-${configName}.json`);
  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.table(clipResults);
  console.table([overall]);
  console.log(`Saved ${outPath}`);
  return output;
}

if (process.argv[1]?.endsWith("run.ts")) {
  const args = process.argv.slice(2);
  const configIndex = args.indexOf("--config");
  runEval(configIndex >= 0 ? args[configIndex + 1] : "current");
}
