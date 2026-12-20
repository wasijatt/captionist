import fs from "node:fs";
import path from "node:path";
import XLSX from "xlsx";

const TARGET_TABS = [
  "UrduWords",
  "EnglishWords",
  "NamesBrands",
  "Rules",
  "TestSentences",
  "NewWords",
];

function cleanStr(value) {
  return String(value ?? "").trim();
}

function splitVariants(raw) {
  const s = cleanStr(raw);
  if (!s) return [];
  return s
    .split(/[,;|/]+/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function normalizeHeader(h) {
  return cleanStr(h).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function getField(rowObj, candidates) {
  for (const key of Object.keys(rowObj)) {
    const norm = normalizeHeader(key);
    for (const cand of candidates) {
      if (norm === cand || norm.includes(cand)) {
        return cleanStr(rowObj[key]);
      }
    }
  }
  return "";
}

function isBlankRow(rowObj) {
  return Object.values(rowObj).every((v) => cleanStr(v) === "");
}

function parseAutoReplaceFlag(raw) {
  const v = cleanStr(raw).toLowerCase();
  if (!v) return true;
  if (v.startsWith("no") || v.includes("context") || v === "false" || v === "0") {
    return false;
  }
  return true;
}

function resolveApprovedText(rowObj, tabName, rowNumber, errors) {
  const statusRaw = getField(rowObj, ["status", "approval"]);
  const status = statusRaw.toLowerCase();

  if (status === "rejected" || status === "not reviewed" || status === "not_reviewed") {
    return { action: "ignore", status };
  }

  const proposed = getField(rowObj, ["correct spelling", "correct", "canonical", "proposed", "word"]);
  const correction = getField(rowObj, ["your correction", "correction"]);

  if (status === "needs change" || status === "needs_change") {
    if (!correction) {
      errors.push(`${tabName} row ${rowNumber}: Status is "Needs change" but "Your correction" is empty.`);
      return { action: "error", status };
    }
    return { action: "needsChange", canonical: correction, status };
  }

  if (status === "approved" || !status) {
    const chosen = proposed || correction;
    if (!chosen) {
      errors.push(`${tabName} row ${rowNumber}: Approved row has no Correct spelling.`);
      return { action: "error", status };
    }
    return { action: "approved", canonical: chosen, status: status || "approved" };
  }

  errors.push(`${tabName} row ${rowNumber}: Unknown Status "${statusRaw}".`);
  return { action: "error", status };
}

/**
 * Parse a workbook (.xlsx) or a directory of tab CSVs into raw tab row arrays.
 */
export function readSpellingSource(inputPath) {
  const resolved = path.resolve(inputPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Input path not found: ${resolved}`);
  }

  const stat = fs.statSync(resolved);
  const tabs = {};

  if (stat.isDirectory()) {
    for (const tab of TARGET_TABS) {
      const csvPath = path.join(resolved, `${tab}.csv`);
      if (fs.existsSync(csvPath)) {
        const wb = XLSX.readFile(csvPath, { type: "file" });
        const firstSheet = wb.SheetNames[0];
        tabs[tab] = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: "" });
      } else {
        tabs[tab] = [];
      }
    }
    return tabs;
  }

  const wb = XLSX.readFile(resolved, { type: "file" });
  if (resolved.toLowerCase().endsWith(".csv")) {
    const firstSheet = wb.SheetNames[0];
    tabs.UrduWords = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: "" });
    return tabs;
  }

  for (const tab of TARGET_TABS) {
    const matchName = wb.SheetNames.find(
      (name) => name.toLowerCase().replace(/\s+/g, "") === tab.toLowerCase()
    );
    tabs[tab] = matchName
      ? XLSX.utils.sheet_to_json(wb.Sheets[matchName], { defval: "" })
      : [];
  }
  return tabs;
}

/**
 * Validate rows across all tabs, detect conflicts, and build lexicon.generated.json structure.
 */
export function buildGeneratedLexicon(tabs) {
  const errors = [];
  const conflicts = [];
  const stats = {};

  const urdu = [];
  const english = [];
  const names = [];
  const rules = [];
  const tests = [];

  const initStat = () => ({ totalRows: 0, approved: 0, needsChange: 0, ignored: 0, imported: 0 });

  // 1. UrduWords + NewWords
  for (const tabName of ["UrduWords", "NewWords"]) {
    const rows = tabs[tabName] ?? [];
    stats[tabName] = initStat();

    rows.forEach((rowObj, idx) => {
      const rowNumber = idx + 2;
      if (isBlankRow(rowObj)) return;
      stats[tabName].totalRows += 1;

      const resolved = resolveApprovedText(rowObj, tabName, rowNumber, errors);
      if (resolved.action === "ignore") {
        stats[tabName].ignored += 1;
        return;
      }
      if (resolved.action === "error") return;
      if (resolved.action === "approved") stats[tabName].approved += 1;
      if (resolved.action === "needsChange") stats[tabName].needsChange += 1;

      const canonical = resolved.canonical;
      const urduScript = getField(rowObj, ["urdu script", "urdu", "script"]);
      const meaning = getField(rowObj, ["meaning", "notes", "english"]);
      const variants = splitVariants(getField(rowObj, ["variants", "wrong", "misspelling"]));
      const autoReplace = parseAutoReplaceFlag(getField(rowObj, ["safe to auto replace", "auto replace", "safe"]));

      urdu.push({
        canonical,
        urduScript,
        meaning,
        variants: variants.filter((v) => v.toLowerCase() !== canonical.toLowerCase()),
        autoReplace,
        _source: `${tabName} row ${rowNumber}`,
      });
      stats[tabName].imported += 1;
    });
  }

  // 2. EnglishWords
  stats.EnglishWords = initStat();
  (tabs.EnglishWords ?? []).forEach((rowObj, idx) => {
    const rowNumber = idx + 2;
    if (isBlankRow(rowObj)) return;
    stats.EnglishWords.totalRows += 1;

    const resolved = resolveApprovedText(rowObj, "EnglishWords", rowNumber, errors);
    if (resolved.action === "ignore") {
      stats.EnglishWords.ignored += 1;
      return;
    }
    if (resolved.action === "error") return;
    if (resolved.action === "approved") stats.EnglishWords.approved += 1;
    if (resolved.action === "needsChange") stats.EnglishWords.needsChange += 1;

    const canonical = resolved.canonical;
    const variants = splitVariants(getField(rowObj, ["variants", "wrong", "phonetic", "misspelling"]));
    const autoReplace = parseAutoReplaceFlag(getField(rowObj, ["safe to auto replace", "auto replace", "safe"]));

    english.push({
      canonical,
      urduScript: "",
      meaning: getField(rowObj, ["meaning", "notes"]),
      variants: variants.filter((v) => v.toLowerCase() !== canonical.toLowerCase()),
      autoReplace,
      _source: `EnglishWords row ${rowNumber}`,
    });
    stats.EnglishWords.imported += 1;
  });

  // 3. NamesBrands
  stats.NamesBrands = initStat();
  (tabs.NamesBrands ?? []).forEach((rowObj, idx) => {
    const rowNumber = idx + 2;
    if (isBlankRow(rowObj)) return;
    stats.NamesBrands.totalRows += 1;

    const resolved = resolveApprovedText(rowObj, "NamesBrands", rowNumber, errors);
    if (resolved.action === "ignore") {
      stats.NamesBrands.ignored += 1;
      return;
    }
    if (resolved.action === "error") return;
    if (resolved.action === "approved") stats.NamesBrands.approved += 1;
    if (resolved.action === "needsChange") stats.NamesBrands.needsChange += 1;

    const canonical = resolved.canonical;
    const variants = splitVariants(getField(rowObj, ["variants", "wrong", "misspelling"]));
    const autoReplace = parseAutoReplaceFlag(getField(rowObj, ["safe to auto replace", "auto replace", "safe"]));

    names.push({
      canonical,
      urduScript: "",
      meaning: getField(rowObj, ["category", "notes", "meaning"]),
      variants: variants.filter((v) => v.toLowerCase() !== canonical.toLowerCase()),
      autoReplace,
      _source: `NamesBrands row ${rowNumber}`,
    });
    stats.NamesBrands.imported += 1;
  });

  // 4. Rules
  stats.Rules = initStat();
  (tabs.Rules ?? []).forEach((rowObj, idx) => {
    const rowNumber = idx + 2;
    if (isBlankRow(rowObj)) return;
    stats.Rules.totalRows += 1;

    const status = getField(rowObj, ["status", "approval"]).toLowerCase();
    if (status === "rejected" || status === "not reviewed" || status === "not_reviewed") {
      stats.Rules.ignored += 1;
      return;
    }
    const correction = getField(rowObj, ["your correction", "correction"]);
    const ruleText =
      status === "needs change" || status === "needs_change"
        ? correction
        : getField(rowObj, ["rule", "description", "correct spelling", "text"]) || correction;

    if ((status === "needs change" || status === "needs_change") && !correction) {
      errors.push(`Rules row ${rowNumber}: Status is "Needs change" but "Your correction" is empty.`);
      return;
    }
    if (!ruleText) return;

    if (status === "needs change" || status === "needs_change") stats.Rules.needsChange += 1;
    else stats.Rules.approved += 1;

    rules.push({
      id: getField(rowObj, ["id"]) || `rule-${rowNumber}`,
      title: getField(rowObj, ["title", "category", "name"]) || `Rule ${rules.length + 1}`,
      rule: ruleText,
    });
    stats.Rules.imported += 1;
  });

  // 5. TestSentences
  stats.TestSentences = initStat();
  (tabs.TestSentences ?? []).forEach((rowObj, idx) => {
    const rowNumber = idx + 2;
    if (isBlankRow(rowObj)) return;
    stats.TestSentences.totalRows += 1;

    const status = getField(rowObj, ["status", "approval"]).toLowerCase();
    if (status === "rejected" || status === "not reviewed" || status === "not_reviewed") {
      stats.TestSentences.ignored += 1;
      return;
    }

    const correction = getField(rowObj, ["your correction", "correction"]);
    if ((status === "needs change" || status === "needs_change") && !correction) {
      errors.push(`TestSentences row ${rowNumber}: Status is "Needs change" but "Your correction" is empty.`);
      return;
    }

    const expected =
      status === "needs change" || status === "needs_change"
        ? correction
        : getField(rowObj, ["approved", "expected", "correct", "roman"]) || correction;
    const rawInput = getField(rowObj, ["raw", "input", "urdu", "source", "wrong"]);

    if (!expected) return;
    if (status === "needs change" || status === "needs_change") stats.TestSentences.needsChange += 1;
    else stats.TestSentences.approved += 1;

    tests.push({
      id: getField(rowObj, ["id"]) || `test-${rowNumber}`,
      input: rawInput || expected,
      expected,
      notes: getField(rowObj, ["notes", "category"]),
    });
    stats.TestSentences.imported += 1;
  });

  // Conflict checks across urdu, english, names
  const allWordEntries = [...urdu, ...english, ...names];
  const canonicalSources = new Map();
  const variantTargets = new Map();

  for (const entry of allWordEntries) {
    const canonKey = entry.canonical.toLowerCase();
    if (canonicalSources.has(canonKey)) {
      conflicts.push(
        `Duplicate canonical "${entry.canonical}" at ${entry._source} (already defined at ${canonicalSources.get(canonKey)}).`
      );
    } else {
      canonicalSources.set(canonKey, entry._source);
    }
  }

  for (const entry of allWordEntries) {
    for (const variant of entry.variants) {
      const varKey = variant.toLowerCase();
      if (canonicalSources.has(varKey) && varKey !== entry.canonical.toLowerCase()) {
        conflicts.push(
          `Variant "${variant}" at ${entry._source} is also a canonical spelling at ${canonicalSources.get(varKey)}.`
        );
      }
      const existing = variantTargets.get(varKey);
      if (existing && existing.canonical.toLowerCase() !== entry.canonical.toLowerCase()) {
        conflicts.push(
          `Variant "${variant}" maps to two different canonical words: "${existing.canonical}" (${existing.source}) and "${entry.canonical}" (${entry._source}).`
        );
      } else if (!existing) {
        variantTargets.set(varKey, { canonical: entry.canonical, source: entry._source });
      }
    }
  }

  const stripMeta = ({ _source, ...rest }) => rest;

  return {
    lexicon: {
      urdu: urdu.map(stripMeta),
      english: english.map(stripMeta),
      names: names.map(stripMeta),
      rules,
      tests,
    },
    stats,
    errors,
    conflicts,
  };
}

export function runImport(inputPath, outputPath = path.join(process.cwd(), "prompts", "lexicon", "lexicon.generated.json")) {
  const tabs = readSpellingSource(inputPath);
  const result = buildGeneratedLexicon(tabs);

  console.log("=== Captionist Spelling Sheet Import Report ===");
  for (const [tab, s] of Object.entries(result.stats)) {
    console.log(
      `${tab}: total=${s.totalRows}, approved=${s.approved}, needsChange=${s.needsChange}, ignored=${s.ignored}, imported=${s.imported}`
    );
  }

  if (result.errors.length > 0) {
    console.error("\nErrors:");
    result.errors.forEach((e) => console.error("  -", e));
  }
  if (result.conflicts.length > 0) {
    console.error("\nConflicts:");
    result.conflicts.forEach((c) => console.error("  -", c));
  }

  if (result.errors.length > 0 || result.conflicts.length > 0) {
    throw new Error(
      `Import aborted with ${result.errors.length} error(s) and ${result.conflicts.length} conflict(s).`
    );
  }

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(result.lexicon, null, 2) + "\n", "utf8");
  console.log(`\nWrote ${outputPath}`);
  return result;
}

const isCli = process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/import-spelling-sheet.mjs");
if (isCli) {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: npm run spelling:import -- <file.xlsx | csv-dir>");
    process.exit(1);
  }
  try {
    runImport(target);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
