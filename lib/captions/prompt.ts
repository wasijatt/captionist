import type { InputLanguage } from "./types";

export const WHISPER_LANGUAGE_MAP: Record<InputLanguage, string> = {
  "roman-urdu": "ur",
  hinglish: "hi",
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

  if (options.language === "roman-urdu") {
    parts.push("Roman Urdu: meri web kafi had tak ban chuki hai magar ab is mein ye language nahi aa rahi, kya aap ne video check ki hai.");
  } else if (options.language === "hinglish") {
    parts.push("Hinglish Roman script: me kahan jaa raha hn, duniya ka sabse intelligent species, wo sun rays ko block karna chaah raha hai, yaar ye video bohot mast hai.");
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
