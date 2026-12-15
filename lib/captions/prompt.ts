import { getSourceLanguageConfig, SOURCE_LANGUAGE_CONFIG, type SourceLanguage } from "@/lib/languages";

export const WHISPER_LANGUAGE_MAP = Object.fromEntries(
  Object.entries(SOURCE_LANGUAGE_CONFIG).map(([id, config]) => [id, config.whisperLanguage])
) as Record<SourceLanguage, string>;

/**
 * Build a concise Whisper conditioning prompt with a language-style sample, glossary, and previous context.
 */
export function buildTranscribePrompt(options: {
  language: string;
  glossary?: string;
  previousText?: string;
}): string {
  const parts: string[] = [];

  const language = getSourceLanguageConfig(options.language);
  parts.push(`${language.label === "Hinglish" ? "Hinglish Roman script" : language.label}: transcribe as spoken; do not translate. Sample: ${language.whisperSample}.`);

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
