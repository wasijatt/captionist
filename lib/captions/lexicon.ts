import romanUrduLexicon from "../../prompts/lexicon/roman-urdu.json";
import hinglishLexicon from "../../prompts/lexicon/hinglish.json";

export type LexiconMap = Record<string, string[]>;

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

export function getLexiconForScript(outputScript: string): LexiconMap {
  if (outputScript === "roman") return BUILTIN_HINGLISH_LEXICON;
  if (outputScript === "roman-urdu") return BUILTIN_ROMAN_URDU_LEXICON;
  return {};
}

function matchCase(source: string, target: string): string {
  if (!source) return target;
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

function buildLookupMap(
  lexicon: LexiconMap,
  userDictionary: UserDictionaryEntry[] = [],
  singleVowelStyle = false
): Map<string, string> {
  const lookup = new Map<string, string>();
  for (const [canonical, variants] of Object.entries(lexicon)) {
    const sourceCanonical = canonical.trim();
    const cleanCanonical = singleVowelStyle ? collapseRepeatedVowels(sourceCanonical) : sourceCanonical;
    if (!cleanCanonical) continue;
    if (sourceCanonical.toLowerCase() !== cleanCanonical.toLowerCase()) {
      lookup.set(sourceCanonical.toLowerCase(), cleanCanonical);
    }
    for (const variant of variants) {
      const key = variant.trim().toLowerCase();
      if (key && !lookup.has(key)) {
        lookup.set(key, cleanCanonical);
      }
    }
  }
  // User dictionary overrides built-in lexicon entries.
  for (const entry of userDictionary) {
    const wrong = entry.wrong.trim().toLowerCase();
    const right = entry.right.trim();
    if (wrong && right) {
      lookup.set(wrong, right);
    }
  }
  return lookup;
}

/**
 * Deterministically replace variant spellings with canonical forms at word boundaries,
 * preserving capitalization and punctuation. Never alters words outside the lexicon.
 */
export function applyCanonicalLexicon(
  text: string,
  lexicon: LexiconMap,
  userDictionary: UserDictionaryEntry[] = [],
  singleVowelStyle = false
): string {
  if (!text) return text;
  const lookup = buildLookupMap(lexicon, userDictionary, singleVowelStyle);
  if (lookup.size === 0) return text;

  return text.replace(/(^|[^\p{L}\p{N}_])([\p{L}\p{N}]+)(?=$|[^\p{L}\p{N}_])/gu, (match, prefix: string, word: string) => {
    const replacement = lookup.get(word.toLowerCase());
    if (!replacement) return match;
    return `${prefix}${matchCase(word, replacement)}`;
  });
}

const URDU_Z_CHARS = /[زذضظ]/u;
const URDU_J_CHAR = /ج/u;
const URDU_F_CHAR = /ف/u;
const URDU_PH_DIGRAPH = /پھ/u;

/**
 * Best-effort consonant validator for Urdu-script -> Roman Urdu word pairs.
 * Fixes ز ذ ض ظ rendered as "j" -> "z", and ف rendered as "ph" (without پھ) -> "f".
 * Never guesses if alignment is missing or ambiguous.
 */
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

    // Rule 1: Urdu ز ذ ض ظ -> "z" (when not ambiguous with ج)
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

    // Rule 2: Urdu ف -> "f", never "ph" (unless Urdu word has aspirated پھ)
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

/**
 * Apply consonant pair validation to a segment's text only when pairs cleanly align with the text.
 */
export function applyConsonantValidatorToText(
  text: string,
  pairs: WordPair[] | undefined,
  debugMode = process.env.NODE_ENV !== "production"
): { text: string; fixes: ConsonantFixLog[] } {
  if (!pairs || !pairs.length) return { text, fixes: [] };
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length !== pairs.length) {
    // Alignment mismatch -> skip validator safely, never guess.
    return { text, fixes: [] };
  }
  const { words, fixes } = validateConsonantPairs(pairs, debugMode);
  if (!fixes.length) return { text, fixes: [] };
  return { text: words.join(" "), fixes };
}
