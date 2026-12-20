import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { buildGeneratedLexicon, runImport } from "../scripts/import-spelling-sheet.mjs";
import {
  applyCanonicalLexicon,
  buildLexiconPromptContext,
  collectUnreviewedWords,
  GENERATED_LEXICON,
  getLexiconForScript,
} from "../lib/captions/lexicon";
import { alignWordsToText } from "../lib/captions/merge";

function buildTestWorkbook(filePath: string) {
  const wb = XLSX.utils.book_new();

  const urduRows = [
    {
      "Correct spelling": "ziyada",
      "Urdu Script": "زیادہ",
      Meaning: "more",
      Variants: "jiyada, zyada",
      "Safe to auto-replace?": "Yes",
      Status: "Approved",
      "Your correction": "",
    },
    {
      "Correct spelling": "saphar",
      "Urdu Script": "سفر",
      Meaning: "travel",
      Variants: "safr",
      "Safe to auto-replace?": "Yes",
      Status: "Needs change",
      "Your correction": "safar",
    },
    {
      "Correct spelling": "rejectedword",
      "Urdu Script": "",
      Meaning: "",
      Variants: "rejvar",
      "Safe to auto-replace?": "Yes",
      Status: "Rejected",
      "Your correction": "",
    },
    {
      "Correct spelling": "unreviewedword",
      "Urdu Script": "",
      Meaning: "",
      Variants: "unrevvar",
      "Safe to auto-replace?": "Yes",
      Status: "Not reviewed",
      "Your correction": "",
    },
    {
      "Correct spelling": "mein",
      "Urdu Script": "میں",
      Meaning: "I / in",
      Variants: "main",
      "Safe to auto-replace?": "No - context",
      Status: "Approved",
      "Your correction": "",
    },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(urduRows), "UrduWords");

  const englishRows = [
    { "Correct spelling": "video", Variants: "vidio", "Safe to auto-replace?": "Yes", Status: "Approved", "Your correction": "" },
    { "Correct spelling": "AI", Variants: "ai", "Safe to auto-replace?": "Yes", Status: "Approved", "Your correction": "" },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(englishRows), "EnglishWords");

  const namesRows = [
    { "Correct spelling": "YouTube", Variants: "you tube", "Safe to auto-replace?": "Yes", Status: "Approved", "Your correction": "" },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(namesRows), "NamesBrands");

  const rulesRows = [
    { ID: "R1", Title: "Z Rule", Rule: "Use z for ز", Status: "Approved", "Your correction": "" },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rulesRows), "Rules");

  const testRows = [
    { ID: "T1", Raw: "jiyada vidio", Approved: "ziyada video", Status: "Approved", "Your correction": "" },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(testRows), "TestSentences");
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([]), "NewWords");

  XLSX.writeFile(wb, filePath);
}

describe("Workbook importer, deterministic post-fix, and unreviewed queue", () => {
  it("imports xlsx workbook respecting Approved, Needs change, Rejected, Not reviewed, and No - context", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "captionist-xlsx-"));
    const xlsxPath = path.join(tmpDir, "approval.xlsx");
    const outPath = path.join(tmpDir, "lexicon.generated.json");

    try {
      buildTestWorkbook(xlsxPath);
      const result = runImport(xlsxPath, outPath);
      expect(result.lexicon.urdu.some((u) => u.canonical === "ziyada")).toBe(true);
      expect(result.lexicon.urdu.some((u) => u.canonical === "safar")).toBe(true);
      expect(result.lexicon.urdu.some((u) => u.canonical === "rejectedword")).toBe(false);
      expect(result.lexicon.urdu.some((u) => u.canonical === "unreviewedword")).toBe(false);

      const meinEntry = result.lexicon.urdu.find((u) => u.canonical === "mein");
      expect(meinEntry?.autoReplace).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("detects conflicts and empty Needs change corrections", () => {
    const res = buildGeneratedLexicon({
      UrduWords: [
        { "Correct spelling": "ziyada", Variants: "zyada", Status: "Approved", "Your correction": "" },
        { "Correct spelling": "bohat", Variants: "zyada", Status: "Approved", "Your correction": "" },
        { "Correct spelling": "bad", Variants: "", Status: "Needs change", "Your correction": "" },
      ],
      EnglishWords: [],
      NamesBrands: [],
      Rules: [],
      TestSentences: [],
      NewWords: [],
    });
    expect(res.errors.length).toBe(1);
    expect(res.conflicts.length).toBe(1);
  });

  it("passes golden TestSentences from lexicon.generated.json with zero mismatches", () => {
    const lexicon = getLexiconForScript("roman-urdu");
    expect(GENERATED_LEXICON.tests.length).toBeGreaterThan(0);
    for (const item of GENERATED_LEXICON.tests) {
      const fixed = applyCanonicalLexicon(item.input, lexicon, [], false, true);
      expect(fixed).toBe(item.expected);
    }
  });

  it("handles boundaries, case preservation, acronyms, multi-word variants, and No - context", () => {
    const lexicon = getLexiconForScript("roman-urdu");
    // "hy" inside "why" must remain untouched; "hy" standalone becomes "hai"
    expect(applyCanonicalLexicon("why hy?", lexicon, [], false, true)).toBe("why hai?");
    // Case preservation + punctuation
    expect(applyCanonicalLexicon("Jiyada, JIYADA! vidio.", lexicon, [], false, true)).toBe(
      "Ziyada, ZIYADA! video."
    );
    // Multi-word variants + acronyms
    expect(applyCanonicalLexicon("you tube par ai aur css vidio insha allah", lexicon, [], false, true)).toBe(
      "YouTube par AI aur CSS video inshaAllah"
    );
    // "No - context" words (main/mein, kya/kiya) never auto-replaced
    expect(applyCanonicalLexicon("main aur mein kya kiya", lexicon, [], false, true)).toBe(
      "main aur mein kya kiya"
    );
  });

  it("re-aligns word timings without altering segment ID or timestamps after post-fix", () => {
    const seg = {
      id: "seg-42",
      start: 12.5,
      end: 16.0,
      text: "you tube par vidio jiyada hai",
      words: [
        { text: "you", start: 12.5, end: 12.9 },
        { text: "tube", start: 12.9, end: 13.3 },
        { text: "par", start: 13.3, end: 13.7 },
        { text: "vidio", start: 13.7, end: 14.3 },
        { text: "jiyada", start: 14.3, end: 15.1 },
        { text: "hai", start: 15.1, end: 16.0 },
      ],
    };
    const lexicon = getLexiconForScript("roman-urdu");
    const fixedText = applyCanonicalLexicon(seg.text, lexicon, [], false, true);
    const aligned = alignWordsToText(fixedText, seg.start, seg.end, seg.words);

    expect(fixedText).toBe("YouTube par video ziyada hai");
    expect(aligned.map((w) => w.text)).toEqual(["YouTube", "par", "video", "ziyada", "hai"]);
    expect(aligned[0].start).toBeGreaterThanOrEqual(seg.start);
    expect(aligned[aligned.length - 1].end).toBeLessThanOrEqual(seg.end);
  });

  it("collects unreviewed words and builds prompt context with rules and few-shots", () => {
    const unreviewed = collectUnreviewedWords(
      [{ id: "s1", text: "ziyada video flibberish xyzbrand" }],
      [],
      ["xyzbrand"]
    );
    expect(unreviewed.map((u) => u.word)).toEqual(["flibberish"]);

    const promptCtx = buildLexiconPromptContext("roman-urdu", [{ wrong: "foo", right: "bar" }]);
    expect(promptCtx).toContain("APPROVED SPELLING RULES:");
    expect(promptCtx).toContain("ENGLISH & BRANDS KEEP-LIST");
    expect(promptCtx).toContain("APPROVED FEW-SHOT EXAMPLES:");
    expect(promptCtx).toContain("foo -> bar");
  });
});
