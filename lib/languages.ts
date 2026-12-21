export const SOURCE_LANGUAGE_CONFIG = {
  "roman-urdu": {
    id: "roman-urdu",
    label: "Roman Urdu",
    whisperLanguage: "ur",
    outputScript: "roman-urdu",
    promptFile: "roman-urdu.md",
    fontFamily: "Poppins",
    rtl: false,
    whisperSample: "meri web kafi had tak ban chuki hai magar ab is mein ye language nahi aa rahi",
  },
  hinglish: {
    id: "hinglish",
    label: "Hinglish",
    whisperLanguage: "ur",
    outputScript: "roman-urdu",
    promptFile: "roman-urdu.md",
    fontFamily: "Poppins",
    rtl: false,
    whisperSample: "yaar ye video bohat acha hai, aaj hum ek naya feature build kar rahe hain",
  },
  urdu: {
    id: "urdu",
    label: "Urdu",
    whisperLanguage: "ur",
    outputScript: "urdu",
    promptFile: "urdu-script.md",
    fontFamily: "Noto Sans Arabic",
    rtl: true,
    whisperSample: "اردو گفتگو میں عام انگریزی الفاظ بھی شامل ہو سکتے ہیں۔",
  },
  hindi: {
    id: "hindi",
    label: "Hindi",
    whisperLanguage: "hi",
    outputScript: "devanagari",
    promptFile: "hindi-devanagari.md",
    fontFamily: "Noto Sans Devanagari",
    rtl: false,
    whisperSample: "आज हम एक नया फीचर बना रहे हैं।",
  },
  punjabi: {
    id: "punjabi",
    label: "Punjabi",
    whisperLanguage: "pa",
    outputScript: "roman-punjabi",
    promptFile: "roman-punjabi.md",
    fontFamily: "Poppins",
    rtl: false,
    whisperSample: "assi ajj ik nava feature bana rahe haan",
  },
  english: {
    id: "english",
    label: "English",
    whisperLanguage: "en",
    outputScript: "english",
    promptFile: "english.md",
    fontFamily: "Poppins",
    rtl: false,
    whisperSample: "We are building a new feature for the video editor.",
  },
} as const;

export const OUTPUT_FORMAT_CONFIG = {
  "roman-urdu": {
    id: "roman-urdu",
    label: "Roman Urdu",
    promptFile: "roman-urdu.md",
    fontFamily: "Poppins",
    rtl: false,
  },
  roman: {
    id: "roman",
    label: "Hinglish (Roman)",
    promptFile: "hinglish.md",
    fontFamily: "Poppins",
    rtl: false,
  },
  "roman-punjabi": {
    id: "roman-punjabi",
    label: "Punjabi (Roman)",
    promptFile: "roman-punjabi.md",
    fontFamily: "Poppins",
    rtl: false,
  },
  devanagari: {
    id: "devanagari",
    label: "Devanagari",
    promptFile: "hindi-devanagari.md",
    fontFamily: "Noto Sans Devanagari",
    rtl: false,
  },
  urdu: {
    id: "urdu",
    label: "Urdu script (Nastaliq)",
    promptFile: "urdu-script.md",
    fontFamily: "Noto Sans Arabic",
    rtl: true,
  },
  english: {
    id: "english",
    label: "English translation",
    promptFile: "english.md",
    fontFamily: "Poppins",
    rtl: false,
  },
} as const;

export type SourceLanguage = keyof typeof SOURCE_LANGUAGE_CONFIG;
export type OutputScript = keyof typeof OUTPUT_FORMAT_CONFIG;

export const SOURCE_LANGUAGE_IDS = Object.keys(SOURCE_LANGUAGE_CONFIG) as [
  SourceLanguage,
  ...SourceLanguage[],
];
export const OUTPUT_FORMAT_IDS = Object.keys(OUTPUT_FORMAT_CONFIG) as [
  OutputScript,
  ...OutputScript[],
];

export function getSourceLanguageConfig(id: string) {
  const config = SOURCE_LANGUAGE_CONFIG[id as SourceLanguage];
  if (!config) throw new Error(`Unknown source language id: "${id}"`);
  return config;
}

export function getOutputFormatConfig(id: string) {
  const config = OUTPUT_FORMAT_CONFIG[id as OutputScript];
  if (!config) throw new Error(`Unknown output format id: "${id}"`);
  return config;
}

export function getDefaultOutputScript(sourceLanguage: string): OutputScript {
  return getSourceLanguageConfig(sourceLanguage).outputScript;
}

export function getWhisperLanguage(sourceLanguage: string): string {
  return getSourceLanguageConfig(sourceLanguage).whisperLanguage;
}