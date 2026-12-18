import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyCanonicalLexicon,
  applyConsonantValidatorToText,
  BUILTIN_HINGLISH_LEXICON,
  BUILTIN_ROMAN_URDU_LEXICON,
  validateConsonantPairs,
} from "../lib/captions/lexicon";
import { computeCanonicalSpellingAccuracy } from "../scripts/eval/wer";
import goldenCases from "./spelling/golden.json";

const FORBIDDEN_WRONG_VARIANTS = [
  "jiyada",
  "jyada",
  "saphar",
  "jaroor",
  "jarur",
  "phaida",
  "pharq",
  "phikr",
  "phauran",
  "phursat",
  "jindagi",
  "jabardast",
  "jaban",
  "jameen",
  "sirph",
  "bilkull",
  "thik",
  "achha",
  "accha",
  "nahin",
  "nahee",
  "lakin",
  "mager",
  "kuchh",
];

describe("Part 1: Roman Urdu & Hinglish canonical spelling", () => {
  it("contains 300+ canonical entries in both Roman Urdu and Hinglish lexicons", () => {
    expect(Object.keys(BUILTIN_ROMAN_URDU_LEXICON).length).toBeGreaterThanOrEqual(300);
    expect(Object.keys(BUILTIN_HINGLISH_LEXICON).length).toBeGreaterThanOrEqual(300);
  });

  it("passes all 80+ golden sentences with zero forbidden wrong variants", () => {
    expect(goldenCases.length).toBeGreaterThanOrEqual(80);
    for (const item of goldenCases) {
      const fixed = applyCanonicalLexicon(item.input, BUILTIN_ROMAN_URDU_LEXICON);
      const tokens = fixed.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
      for (const bad of FORBIDDEN_WRONG_VARIANTS) {
        expect(tokens).not.toContain(bad);
      }
      expect(computeCanonicalSpellingAccuracy(fixed)).toBe(1);
    }
  });

  it("preserves capitalization, punctuation, and leaves ambiguous/unknown words untouched", () => {
    const input = "Jiyada tar, Saphar! main aur mein video caption.";
    const output = applyCanonicalLexicon(input, BUILTIN_ROMAN_URDU_LEXICON);
    expect(output).toBe("Ziyada tar, Safar! main aur mein video caption.");
  });

  it("gives user dictionary priority over built-in lexicon", () => {
    const output = applyCanonicalLexicon("jiyada safar", BUILTIN_ROMAN_URDU_LEXICON, [
      { wrong: "ziyada", right: "ziyadah" },
      { wrong: "jiyada", right: "ziyadah" },
    ]);
    expect(output).toBe("ziyadah safar");
  });

  it("validates Urdu-script consonant pairs (z vs j, f vs ph) and skips on alignment mismatch", () => {
    const { words, fixes } = validateConsonantPairs(
      [
        { u: "زیادہ", r: "jiyada" },
        { u: "سفر", r: "saphar" },
        { u: "پھول", r: "phool" },
        { u: "جواب", r: "jawab" },
      ],
      false
    );
    expect(words).toEqual(["ziyada", "safar", "phool", "jawab"]);
    expect(fixes.length).toBe(2);

    // Alignment mismatch -> must skip safely without guessing
    const skipped = applyConsonantValidatorToText("ziyada safar extra", [
      { u: "زیادہ", r: "jiyada" },
      { u: "سفر", r: "saphar" },
    ]);
    expect(skipped.text).toBe("ziyada safar extra");
    expect(skipped.fixes.length).toBe(0);
  });

  it("includes canonical spelling rules and 40+ few-shot examples in prompts", () => {
    const ruPrompt = fs.readFileSync(path.join(process.cwd(), "prompts", "roman-urdu.md"), "utf8");
    const hiPrompt = fs.readFileSync(path.join(process.cwd(), "prompts", "hinglish.md"), "utf8");
    expect((ruPrompt.match(/^\d+\.\s+Input:/gm) ?? []).length).toBeGreaterThanOrEqual(40);
    expect((hiPrompt.match(/^\d+\.\s+Input:/gm) ?? []).length).toBeGreaterThanOrEqual(40);
  });
});
