import romanUrduLexicon from "../../prompts/lexicon/roman-urdu.json";
import hinglishLexicon from "../../prompts/lexicon/hinglish.json";
import generatedLexicon from "../../prompts/lexicon/lexicon.generated.json";

export type LexiconMap = Record<string, string[]>;

export interface GeneratedLexiconEntry {
  canonical: string;
  urduScript?: string;
  meaning?: string;
  variants: string[];
  autoReplace: boolean;
}

export interface GeneratedLexiconFile {
  urdu: GeneratedLexiconEntry[];
  english: GeneratedLexiconEntry[];
  names: GeneratedLexiconEntry[];
  rules: Array<{ id: string; title: string; rule: string }>;
  tests: Array<{ id: string; input: string; expected: string; notes?: string }>;
}

export interface UserDictionaryEntry {
  id?: string;
  wrong: string;
  right: string;
}

export interface WordPair {
  u: string;
  r: string;
}

export interface ConsonantFixLog {
  urdu: string;
  before: string;
  after: string;
  rule: "z-from-j" | "f-from-ph";
}

export const BUILTIN_ROMAN_URDU_LEXICON: LexiconMap = romanUrduLexicon;
export const BUILTIN_HINGLISH_LEXICON: LexiconMap = hinglishLexicon;
export const GENERATED_LEXICON = generatedLexicon as GeneratedLexiconFile;

export function getLexiconForScript(outputScript: string): LexiconMap {
  if (outputScript === "roman") {
    const merged: LexiconMap = { ...BUILTIN_HINGLISH_LEXICON };
    for (const entry of [
      ...GENERATED_LEXICON.english,
      ...GENERATED_LEXICON.names,
    ]) {
      if (!entry.autoReplace) continue;
      const existing = merged[entry.canonical] ?? [];
      merged[entry.canonical] = [...new Set([...existing, ...entry.variants])];
    }
    return merged;
  }
  if (outputScript === "roman-urdu") {
    const merged: LexiconMap = { ...BUILTIN_ROMAN_URDU_LEXICON };
    for (const entry of [
      ...GENERATED_LEXICON.urdu,
      ...GENERATED_LEXICON.english,
      ...GENERATED_LEXICON.names,
    ]) {
      if (!entry.autoReplace) continue;
      const existing = merged[entry.canonical] ?? [];
      const set = new Set([...existing, ...entry.variants]);
      merged[entry.canonical] = [...set];
    }
    return merged;
  }
  return {};
}

function hasMixedOrUpperCanonical(canonical: string): boolean {
  // Acronyms (AI, CSS, PDF) or Brand/MixedCase (YouTube, Captionist, inshaAllah)
  return /[A-Z]/.test(canonical);
}

function matchCase(source: string, target: string): string {
  if (!source) return target;
  if (hasMixedOrUpperCanonical(target)) {
    return target;
  }
  if (source.length > 1 && source === source.toUpperCase() && source !== source.toLowerCase()) {
    return target.toUpperCase();
  }
  const first = source[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target[0].toUpperCase() + target.slice(1);
  }
  return target.toLowerCase();
}

function collapseRepeatedVowels(word: string): string {
  return word.replace(/([aeiou])\1+/giu, "$1");
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface CompiledLexiconMatcher {
  regex: RegExp | null;
  lookup: Map<string, string>;
}

/**
 * Compile a single-pass longest-variant-first matcher with Unicode-aware word boundaries.
 */
export function compileLexiconMatcher(
  lexicon: LexiconMap,
  userDictionary: UserDictionaryEntry[] = [],
  singleVowelStyle = false,
  includeGenerated = false
): CompiledLexiconMatcher {
  const lookup = new Map<string, string>();
  const contextBlocked = new Set<string>();

  if (includeGenerated) {
    for (const entry of GENERATED_LEXICON.urdu) {
      if (!entry.autoReplace) {
        contextBlocked.add(entry.canonical.toLowerCase());
        for (const v of entry.variants) contextBlocked.add(v.toLowerCase());
      }
    }
  }

  for (const [canonical, variants] of Object.entries(lexicon)) {
    const sourceCanonical = canonical.trim();
    const cleanCanonical = singleVowelStyle ? collapseRepeatedVowels(sourceCanonical) : sourceCanonical;
    if (!cleanCanonical) continue;
    if (contextBlocked.has(sourceCanonical.toLowerCase())) continue;

    if (sourceCanonical.toLowerCase() !== cleanCanonical.toLowerCase()) {
      lookup.set(sourceCanonical.toLowerCase(), cleanCanonical);
    }
    for (const variant of variants) {
      const key = variant.trim().toLowerCase();
      if (key && !contextBlocked.has(key) && !lookup.has(key)) {
        lookup.set(key, cleanCanonical);
      }
    }
  }

  if (includeGenerated) {
    for (const entry of [
      ...GENERATED_LEXICON.urdu,
      ...GENERATED_LEXICON.english,
      ...GENERATED_LEXICON.names,
    ]) {
      if (!entry.autoReplace) continue;
      const canon = entry.canonical.trim();
      if (!canon) continue;
      if (hasMixedOrUpperCanonical(canon)) {
        lookup.set(canon.toLowerCase(), canon);
      }
      for (const variant of entry.variants) {
        const key = variant.trim().toLowerCase();
        if (key) {
          lookup.set(key, canon);
        }
      }
    }
  }

  // User dictionary always has highest priority.
  for (const entry of userDictionary) {
    const wrong = entry.wrong.trim().toLowerCase();
    const right = entry.right.trim();
    if (wrong && right) {
      lookup.set(wrong, right);
    }
  }

  if (lookup.size === 0) {
    return { regex: null, lookup };
  }

  // Longest-variant-first alternation so multi-word phrases ("you tube", "insha allah") win.
  const keys = [...lookup.keys()].sort((a, b) => b.length - a.length);
  const pattern = keys
    .map((k) => escapeRegExp(k).replace(/\s+/g, "\\s+"))
    .join("|");
  const regex = new RegExp(`(?<![\\p{L}\\p{N}_])(${pattern})(?![\\p{L}\\p{N}_])`, "giu");

  return { regex, lookup };
}

/**
 * Deterministically replace variant spellings with canonical forms in a single longest-first pass,
 * preserving sentence-case, ALL CAPS, acronyms, and punctuation. Never alters unlisted words.
 */
export function applyCanonicalLexicon(
  text: string,
  lexicon: LexiconMap,
  userDictionary: UserDictionaryEntry[] = [],
  singleVowelStyle = false,
  includeGenerated = false
): string {
  if (!text) return text;
  const { regex, lookup } = compileLexiconMatcher(
    lexicon,
    userDictionary,
    singleVowelStyle,
    includeGenerated
  );
  if (!regex) return text;

  return text.replace(regex, (matched) => {
    const normalizedKey = matched.replace(/\s+/g, " ").toLowerCase();
    const replacement = lookup.get(normalizedKey);
    if (!replacement) return matched;
    return matchCase(matched, replacement);
  });
}

/**
 * Build prompt injection text from approved workbook rules, English-keep list, context hints, and few-shot tests.
 */
export function buildLexiconPromptContext(
  outputScript: string,
  userDictionary: UserDictionaryEntry[] = []
): string {
  const parts: string[] = [];

  if (GENERATED_LEXICON.rules.length > 0) {
    parts.push(
      "APPROVED SPELLING RULES:\n" +
        GENERATED_LEXICON.rules.map((r) => `- ${r.title}: ${r.rule}`).join("\n")
    );
  }

  if (outputScript === "roman-urdu" || outputScript === "roman") {
    const contextWords = GENERATED_LEXICON.urdu
      .filter((u) => !u.autoReplace)
      .map((u) => `${u.canonical} (variants: ${u.variants.join("/")})`);
    if (contextWords.length > 0) {
      parts.push(`CONTEXT-SENSITIVE WORDS (choose by sentence meaning): ${contextWords.join("; ")}`);
    }

    const keepEnglish = [
      ...GENERATED_LEXICON.english.map((e) => e.canonical),
      ...GENERATED_LEXICON.names.map((n) => n.canonical),
    ];
    if (keepEnglish.length > 0) {
      parts.push(`ENGLISH & BRANDS KEEP-LIST (preserve exact spelling/casing): ${keepEnglish.join(", ")}`);
    }

    const fewShots = GENERATED_LEXICON.tests.slice(0, 25);
    if (fewShots.length > 0) {
      parts.push(
        "APPROVED FEW-SHOT EXAMPLES:\n" +
          fewShots.map((t, idx) => `${idx + 1}. "${t.input}" -> "${t.expected}"`).join("\n")
      );
    }
  }

  if (userDictionary.length > 0) {
    parts.push(
      `USER DICTIONARY OVERRIDES: ${userDictionary.map((u) => `${u.wrong} -> ${u.right}`).join(", ")}`
    );
  }

  return parts.join("\n\n");
}

const COMMON_WORDS_SET = new Set([
  "a", "an", "the", "is", "are", "was", "were", "am", "be", "been", "to", "of", "in", "on", "at",
  "for", "from", "by", "with", "and", "or", "but", "not", "no", "yes", "this", "that", "these",
  "those", "it", "its", "he", "she", "we", "they", "you", "your", "my", "our", "his", "her",
  "hai", "hain", "ho", "tha", "thi", "the", "ka", "ki", "ke", "ko", "se", "par", "pe", "mein",
  "main", "ne", "ye", "wo", "aur", "bhi", "to", "hi", "ab", "jab", "tab", "kab", "kya", "kiya",
  "ek", "do", "teen", "char", "paanch", "har", "sab", "koi", "kuch", "kar", "karo", "karna",
  "karta", "karti", "karte", "raha", "rahi", "rahe", "gaya", "gayi", "gaye", "hua", "hui", "huye",
  "mera", "meri", "mere", "tera", "teri", "tere", "aap", "tum", "hum", "un", "in", "us", "is",
  "apna", "apni", "apne", "baat", "din", "raat", "ghar", "kaam", "naam", "haal", "video", "audio",
  "website", "caption", "captions", "app", "mobile", "internet", "time", "minute", "second",
]);

export interface UnreviewedWordItem {
  word: string;
  count: number;
  segmentIds: string[];
  sampleText: string;
}

/**
 * Collect words from captions that are not present in the approved lexicon, common-word list,
 * user dictionary, or permanently ignored words.
 */
export function collectUnreviewedWords(
  segments: Array<{ id: string; text: string }>,
  userDictionary: UserDictionaryEntry[] = [],
  ignoredWords: string[] = []
): UnreviewedWordItem[] {
  const known = new Set<string>(COMMON_WORDS_SET);

  for (const [canon, variants] of Object.entries(BUILTIN_ROMAN_URDU_LEXICON)) {
    known.add(canon.toLowerCase());
    variants.forEach((v) => known.add(v.toLowerCase()));
  }
  for (const entry of [
    ...GENERATED_LEXICON.urdu,
    ...GENERATED_LEXICON.english,
    ...GENERATED_LEXICON.names,
  ]) {
    known.add(entry.canonical.toLowerCase());
    entry.variants.forEach((v) => known.add(v.toLowerCase()));
  }
  for (const u of userDictionary) {
    known.add(u.wrong.toLowerCase());
    known.add(u.right.toLowerCase());
  }
  for (const ig of ignoredWords) {
    known.add(ig.trim().toLowerCase());
  }

  const map = new Map<string, UnreviewedWordItem>();
  for (const seg of segments) {
    const tokens = seg.text.match(/[\p{L}][\p{L}'-]*/gu) ?? [];
    for (const rawTok of tokens) {
      const clean = rawTok.replace(/^'+|'+$/g, "");
      if (clean.length < 2) continue;
      const key = clean.toLowerCase();
      if (known.has(key)) continue;

      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.segmentIds.includes(seg.id)) existing.segmentIds.push(seg.id);
      } else {
        map.set(key, {
          word: clean,
          count: 1,
          segmentIds: [seg.id],
          sampleText: seg.text,
        });
      }
    }
  }

  return [...map.values()].sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
}

const URDU_Z_CHARS = /[زذضظ]/u;
const URDU_J_CHAR = /ج/u;
const URDU_F_CHAR = /ف/u;
const URDU_PH_DIGRAPH = /پھ/u;

export function validateConsonantPairs(
  pairs: WordPair[],
  debugMode = process.env.NODE_ENV !== "production"
): { words: string[]; fixes: ConsonantFixLog[] } {
  const fixes: ConsonantFixLog[] = [];
  const words = pairs.map((pair) => {
    const u = (pair.u ?? "").trim();
    const r = (pair.r ?? "").trim();
    if (!u || !r) return r;

    let next = r;

    if (URDU_Z_CHARS.test(u)) {
      if (!URDU_J_CHAR.test(u) && /j/i.test(next)) {
        const fixed = next.replace(/j/g, "z").replace(/J/g, "Z");
        if (fixed !== next) {
          fixes.push({ urdu: u, before: next, after: fixed, rule: "z-from-j" });
          next = fixed;
        }
      } else if (/^[زذضظ]/u.test(u) && /^j/i.test(next)) {
        const fixed = (next[0] === "J" ? "Z" : "z") + next.slice(1);
        fixes.push({ urdu: u, before: next, after: fixed, rule: "z-from-j" });
        next = fixed;
      }
    }

    if (URDU_F_CHAR.test(u) && !URDU_PH_DIGRAPH.test(u) && /ph/i.test(next)) {
      const fixed = next.replace(/ph/gi, (m) => (m[0] === "P" ? "F" : "f"));
      if (fixed !== next) {
        fixes.push({ urdu: u, before: next, after: fixed, rule: "f-from-ph" });
        next = fixed;
      }
    }

    return next;
  });

  if (debugMode && fixes.length > 0) {
    console.info("[Captionist][consonant-validator] Auto-fixed pairs:", fixes);
  }

  return { words, fixes };
}

export function applyConsonantValidatorToText(
  text: string,
  pairs: WordPair[] | undefined,
  debugMode = process.env.NODE_ENV !== "production"
): { text: string; fixes: ConsonantFixLog[] } {
  if (!pairs || !pairs.length) return { text, fixes: [] };
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== pairs.length) {
    return { text, fixes: [] };
  }
  const { words, fixes } = validateConsonantPairs(pairs, debugMode);
  if (!fixes.length) return { text, fixes: [] };
  return { text: words.join(" "), fixes };
}
