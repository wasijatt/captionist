import type { SourceLanguage } from "../languages";

const URDU_WORDS: Record<string, string> = {
  "ہے": "hai", "ہیں": "hain", "نہیں": "nahi", "کیا": "kya", "کا": "ka", "کی": "ki", "کے": "ke",
  "میں": "mein", "یہ": "ye", "وہ": "wo", "اور": "aur", "سے": "se", "کو": "ko", "ہو": "ho",
  "تھا": "tha", "تھی": "thi", "بھی": "bhi", "تو": "to", "آپ": "aap", "یار": "yaar", "اچھا": "acha",
  "مجھے": "mujhe", "بات": "baat", "سمجھ": "samajh", "آئی": "aayi", "گیا": "gaya", "جا": "ja",
  "رہے": "rahe", "بہت": "bohat", "موسم": "mausam", "آج": "aaj",
};

const HINDI_WORDS: Record<string, string> = {
  "है": "hai", "हैं": "hain", "नहीं": "nahi", "क्या": "kya", "का": "ka", "की": "ki", "के": "ke",
  "में": "mein", "ये": "ye", "यह": "ye", "वो": "wo", "वह": "wo", "और": "aur", "से": "se",
  "को": "ko", "हो": "ho", "था": "tha", "थी": "thi", "भी": "bhi", "तो": "to", "आप": "aap",
  "यार": "yaar", "अच्छा": "acha", "बहुत": "bohat",
  "ज्यादा": "ziyada", "ज़्यादा": "ziyada", "क्योंकि": "kyunke", "ठीक": "theek",
  "मुझे": "mujhe", "बात": "baat", "समझ": "samajh", "आई": "aayi", "गया": "gaya", "जा": "ja",
  "रहे": "rahe", "आज": "aaj", "मौसम": "mausam", "नाइस": "nice",
};

const URDU_CHARS: Record<string, string> = {
  "ا": "a", "آ": "aa", "ب": "b", "پ": "p", "ت": "t", "ٹ": "t", "ث": "s", "ج": "j", "چ": "ch",
  "ح": "h", "خ": "kh", "د": "d", "ڈ": "d", "ذ": "z", "ر": "r", "ڑ": "r", "ز": "z", "ژ": "zh",
  "س": "s", "ش": "sh", "ص": "s", "ض": "z", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f",
  "ق": "q", "ک": "k", "گ": "g", "ل": "l", "م": "m", "ن": "n", "ں": "n", "و": "w", "ہ": "h",
  "ھ": "h", "ء": "", "ئ": "e", "ی": "i", "ے": "e", "ؤ": "o", "َ": "a", "ِ": "i", "ُ": "u",
  "ّ": "", "ْ": "", "،": ",", "؟": "?",
};

const HINDI_NUKTA: Record<string, string> = {
  "फ": "f", "ज": "z", "क": "q", "ख": "kh", "ग": "gh", "ड": "r",
};

const HINDI_CHARS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "w", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ँ": "n", "ः": "h", "़": "",
  "्": "", "।": ".", ",": ",", "?": "?",
};

export const ROMAN_URDU_FUNCTION_WORDS = new Set([
  "hai", "nahi", "kya", "ka", "ki", "ke", "mein", "ye", "wo", "aur", "se", "ko", "ho", "tha", "bhi", "to",
]);

export const ENGLISH_FUNCTION_WORDS = new Set([
  "the", "is", "are", "of", "and", "to", "in", "that", "it", "for", "i", "you", "we", "he", "she",
  "they", "this", "these", "those", "who", "where", "what", "why", "when", "did", "do", "does", "was",
  "were", "will", "would", "can", "could", "my", "your", "with", "from", "not",
]);

export function isLatinScriptOnly(text: string): boolean {
  return !/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\u0900-\u097f]/u.test(text) &&
    [...text].every((char) => !/\p{L}/u.test(char) || /\p{Script=Latin}/u.test(char));
}

export function languageFunctionWordCounts(text: string): { roman: number; english: number } {
  const tokens = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  return {
    roman: tokens.filter((token) => ROMAN_URDU_FUNCTION_WORDS.has(token)).length,
    english: tokens.filter((token) => ENGLISH_FUNCTION_WORDS.has(token)).length,
  };
}

export function looksLikeEnglishTranslation(text: string): boolean {
  const tokens = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (tokens.length < 5) return false;
  const { roman, english } = languageFunctionWordCounts(text);
  // "to" occurs in both lists; the ratio reduces false positives in code-switched captions.
  return english >= 2 && english / Math.max(1, english + roman) >= 0.65;
}

export function validateRomanOutput(text: string, sourceLanguage: SourceLanguage): string[] {
  const reasons: string[] = [];
  if (!isLatinScriptOnly(text)) reasons.push("Roman output contains non-Latin script characters");
  if (sourceLanguage !== "english" && looksLikeEnglishTranslation(text)) {
    reasons.push("Roman output appears to be English rather than the selected source language");
  }
  return reasons;
}

function transliterateDevanagariWord(word: string): string {
  const chars = [...word];
  let output = "";
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (char === "्") continue;
    const nukta = chars[i + 1] === "़";
    const mapped = nukta ? HINDI_NUKTA[char] ?? HINDI_CHARS[char] : HINDI_CHARS[char];
    if (nukta) i += 1;
    if (mapped === undefined) {
      output += /[\u0900-\u097f]/u.test(char) ? "" : char;
      continue;
    }
    const isConsonant = /^[क-ह]$/u.test(char);
    output += mapped;
    if (isConsonant && chars[i + 1] !== "्" && !/^[ािीुूृेैोौंँः़]$/u.test(chars[i + 1] ?? "")) output += "a";
  }
  return output;
}

export function transliterateToLatin(text: string, sourceLanguage: SourceLanguage): string {
  const wordMap = sourceLanguage === "hinglish" || sourceLanguage === "hindi" ? HINDI_WORDS : URDU_WORDS;
  const charMap = sourceLanguage === "hinglish" || sourceLanguage === "hindi" ? HINDI_CHARS : URDU_CHARS;
  return text.replace(/[\p{L}\p{M}]+/gu, (word) => {
    if (wordMap[word]) return wordMap[word];
    if (/[\u0900-\u097f]/u.test(word)) return transliterateDevanagariWord(word);
    if (/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/u.test(word)) {
      return [...word].map((char) => charMap[char] ?? (/\p{Script=Arabic}/u.test(char) ? "" : char)).join("");
    }
    return word;
  });
}