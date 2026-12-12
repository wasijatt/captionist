import fs from "node:fs";

// Evaluation CLI placeholder: run against your own human-corrected SRT set.
// This file is intentionally independent of provider API keys.
console.log("WER evaluation CLI ready. Add --sample and --reference implementation samples to scripts/eval/samples.");

const args = process.argv.slice(2);
const value = (name: string) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const referencePath = value("--reference");
const hypothesisPath = value("--hypothesis");
if (!referencePath) { console.log("Usage: npm run eval:wer -- --reference reference.srt [--hypothesis hypothesis.srt]"); process.exit(0); }

const stripSrt = (text: string) => text.replace(/^\d+\s*$/gm, "").replace(/^\d{2}:\d{2}:\d{2}[,.]\d{3}\s-->.*$/gm, " ").replace(/<[^>]+>/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/[^\p{L}\p{N}'\-]+/gu, " ").trim().toLowerCase();
const reference = stripSrt(fs.readFileSync(referencePath, "utf8")).split(/\s+/).filter(Boolean);
const hypothesis = hypothesisPath ? stripSrt(fs.readFileSync(hypothesisPath, "utf8")).split(/\s+/).filter(Boolean) : [];

const row = Array(hypothesis.length + 1).fill(0).map((_, i) => Array(reference.length + 1).fill(0).map((_, j) => i === 0 ? j : j === 0 ? i : 0));
for (let i = 1; i <= hypothesis.length; i++) for (let j = 1; j <= reference.length; j++) row[i][j] = Math.min(row[i - 1][j] + 1, row[i][j - 1] + 1, row[i - 1][j - 1] + (hypothesis[i - 1] === reference[j - 1] ? 0 : 1));
const wer = reference.length ? row[hypothesis.length][reference.length] / reference.length : 0;
console.log(JSON.stringify({ referenceWords: reference.length, hypothesisWords: hypothesis.length, levenshteinDistance: row[hypothesis.length][reference.length], wer: Number(wer.toFixed(4)) }, null, 2));
