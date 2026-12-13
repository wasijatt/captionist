export type OutputScript = "roman" | "devanagari" | "urdu" | "english";
export type InputLanguage = "hinglish" | "roman-urdu" | "urdu" | "hindi" | "punjabi" | "english";
export type CaptionPosition = "top" | "middle" | "bottom";

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  confidence?: number;
  avgLogprob?: number;
  noSpeechProb?: number;
  needsReview?: boolean;
  reviewReason?: string;
}

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number;
  color: string;
  background: boolean;
  position: CaptionPosition;
  rtl: boolean;
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: "Noto Sans",
  fontSize: 48,
  color: "#FFFFFF",
  background: true,
  position: "bottom",
  rtl: false,
};
