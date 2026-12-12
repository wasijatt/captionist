export type OutputScript = "roman" | "devanagari" | "urdu" | "english";
export type InputLanguage = "hinglish" | "roman-urdu" | "urdu" | "hindi" | "punjabi" | "english";

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
}
