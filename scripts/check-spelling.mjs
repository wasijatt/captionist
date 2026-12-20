import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const generatedPath = path.join(root, "prompts", "lexicon", "lexicon.generated.json");

if (!fs.existsSync(generatedPath)) {
  console.error(`Missing ${generatedPath}. Run npm run spelling:import first.`);
  process.exit(1);
}

const lexicon = JSON.parse(fs.readFileSync(generatedPath, "utf8"));
const variantToCanon = new Map();

for (const entry of [...(lexicon.urdu ?? []), ...(lexicon.english ?? []), ...(lexicon.names ?? [])]) {
  if (!entry.autoReplace) continue;
  for (const variant of entry.variants ?? []) {
    const k = String(variant).trim().toLowerCase();
    if (k && k !== String(entry.canonical).trim().toLowerCase()) {
      variantToCanon.set(k, entry.canonical);
    }
  }
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const keys = [...variantToCanon.keys()].sort((a, b) => b.length - a.length);
const regex = keys.length
  ? new RegExp(`(?<![\\p{L}\\p{N}_])(${keys.map((k) => escapeRegExp(k).replace(/\\s+/g, "\\\\s+")).join("|")})(?![\\p{L}\\p{N}_])`, "giu")
  : null;

const violations = [];

function checkText(location, text) {
  if (!regex || !text) return;
  let match;
  regex.lastIndex = 0;
  while ((match = regex.exec(text)) !== null) {
    const found = match[1];
    const canon = variantToCanon.get(found.replace(/\s+/g, " ").toLowerCase());
    violations.push(`${location}: found variant "${found}" (expected "${canon}")`);
  }
}

// 1. Check Output lines in prompts/roman-urdu.md
const romanPromptPath = path.join(root, "prompts", "roman-urdu.md");
if (fs.existsSync(romanPromptPath)) {
  const lines = fs.readFileSync(romanPromptPath, "utf8").split(/\r?\n/);
  lines.forEach((line, idx) => {
    const m = /^\s*Output:\s*"(.+)"\s*$/i.exec(line);
    if (m) checkText(`prompts/roman-urdu.md:${idx + 1}`, m[1]);
  });
}

// 2. Check template sample texts
const templatesDir = path.join(root, "templates");
if (fs.existsSync(templatesDir)) {
  for (const file of fs.readdirSync(templatesDir)) {
    if (!file.endsWith(".json")) continue;
    const raw = JSON.parse(fs.readFileSync(path.join(templatesDir, file), "utf8"));
    if (typeof raw.sampleText === "string") {
      checkText(`templates/${file}`, raw.sampleText);
    }
  }
}

// 3. Check expected fields in tests/spelling/golden.json and tests/samples/roman-urdu/reference.srt
const goldenPath = path.join(root, "tests", "spelling", "golden.json");
if (fs.existsSync(goldenPath)) {
  const golden = JSON.parse(fs.readFileSync(goldenPath, "utf8"));
  for (const item of golden) {
    checkText(`tests/spelling/golden.json#${item.id}`, item.expected);
  }
}

const refSrtPath = path.join(root, "tests", "samples", "roman-urdu", "reference.srt");
if (fs.existsSync(refSrtPath)) {
  const refSrt = fs.readFileSync(refSrtPath, "utf8");
  checkText("tests/samples/roman-urdu/reference.srt", refSrt);
}

if (violations.length > 0) {
  console.error(`Spelling check failed with ${violations.length} violation(s):`);
  violations.forEach((v) => console.error("  -", v));
  process.exit(1);
}

console.log(`Spelling check passed: 0 wrong variants found across prompts, templates, and test fixtures (${variantToCanon.size} variants checked).`);
