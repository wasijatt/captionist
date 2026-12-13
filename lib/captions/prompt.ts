import type { InputLanguage } from "./types";

export const WHISPER_LANGUAGE_MAP: Record<InputLanguage, string> = {
  hinglish: "hi",
  "roman-urdu": "ur",
  urdu: "ur",
  hindi: "hi",
  punjabi: "pa",
  english: "en",
};

/**
 * Build a concise Whisper conditioning prompt with a language-style sample, glossary, and previous context.
 */
export function buildTranscribePrompt(options: {
  language: string;
  glossary?: string;
  previousText?: string;
}): string {
  const parts: string[] = [];

  if (options.language === "hinglish") {
    parts.push("Hinglish Roman script: yaar ye video bohot mast hai, aaj hum log naya topic cover karenge.");
  } else if (options.language === "roman-urdu") {
    parts.push("Roman Urdu: yeh video bohat zabardast hai, aaj hum nayi cheez seekh rahe hain.");
  } else if (options.language === "urdu") {
    parts.push("Urdu speech with natural English terms.");
  } else if (options.language === "hindi") {
    parts.push("Hindi speech with natural technical and English terms.");
  } else if (options.language === "punjabi") {
    parts.push("Punjabi speech with natural conversational phrasing.");
  }

  const glossaryClean = options.glossary?.trim();
  if (glossaryClean) {
    parts.push(`Glossary: ${glossaryClean}`);
  }

  const prevClean = options.previousText?.trim();
  if (prevClean) {
    parts.push(`Previous: ${prevClean.slice(-220)}`);
  }

  return parts.join(" ").trim();
}
