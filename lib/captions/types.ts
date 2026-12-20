import type { OutputScript, SourceLanguage } from "@/lib/languages";
import { type AnimationConfig, DEFAULT_ANIMATION_CONFIG } from "@/lib/templates/animation";

export type { OutputScript };
export type InputLanguage = SourceLanguage;
export type CaptionPosition = "top" | "middle" | "bottom";
export type CaptionAlignment = "left" | "center" | "right";

export interface WordTiming {
  text: string;
  start: number;
  end: number;
  emphasized?: boolean;
}

export interface CaptionLine {
  words: WordTiming[];
}

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: WordTiming[];
  lines?: CaptionLine[];
  locked?: boolean;
  templateId?: string | null;
  styleOverrides?: Partial<CaptionStyle> | null;
  alternatives?: Array<{ text: string; source: string; score: number }>;

  confidence?: number;
  avgLogprob?: number;
  noSpeechProb?: number;
  needsReview?: boolean;
  reviewReason?: string;
  sourceLanguage?: string;
  outputScript?: string;
}

export interface CaptionLineSettings {
  wordsPerLine: number;
  maxCharsPerLine: number;
  maxDurationSeconds: number;
  minDurationSeconds: number;
  breakAtPauses: boolean;
  pauseThresholdMs: number;
  breakAtPunctuation: boolean;
  balanceLines: boolean;
}

export const DEFAULT_CAPTION_LINE_SETTINGS: CaptionLineSettings = {
  wordsPerLine: 5,
  maxCharsPerLine: 42,
  maxDurationSeconds: 4.0,
  minDurationSeconds: 0.8,
  breakAtPauses: true,
  pauseThresholdMs: 350,
  breakAtPunctuation: true,
  balanceLines: true,
};

export interface CaptionStyle {
  fontFamily: string;
  fontSize: number;
  textSizePercent?: number;
  bold: boolean;
  italic: boolean;
  uppercase: boolean;
  color: string;
  activeWordHighlight: boolean;
  activeWordColor: string;
  background: boolean;
  backgroundColor: string;
  backgroundOpacity: number;
  outlineWidth: number;
  shadowDepth: number;
  position: CaptionPosition;
  alignment: CaptionAlignment;
  marginV: number;
  positionX: number;
  positionY: number;
  kickerAlignment: CaptionAlignment;
  headlineAlignment: CaptionAlignment;
  tailAlignment: CaptionAlignment;
  kickerX: number;
  kickerY: number;
  headlineX: number;
  headlineY: number;
  tailX: number;
  tailY: number;
  kickerFontFamily?: string;
  headlineFontFamily?: string;
  tailFontFamily?: string;
  kickerSizeScale?: number;
  headlineSizeScale?: number;
  tailSizeScale?: number;
  kickerColor?: string;
  headlineColor?: string;
  tailColor?: string;
  scatterHorizontalSpread?: number;
  scatterVerticalSpread?: number;
  scatterSizeVariation?: number;
  scatterMinFontSize?: number;
  scatterMaxFontSize?: number;
  scatterGroupSize?: 3 | 4;
  scatterColorVariation?: number;
  scatterMotionDistance?: number;
  scatterMotionDurationMs?: number;
  maxWordsPerLine: number;
  wordsPerCaption: number;
  smallTextScale: number;
  animationEnabled: boolean;
  animationSpeed: number;
  animationIntensity: number;
  autoEmphasis: boolean;
  rtl: boolean;
  animationConfig?: AnimationConfig;
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: "Poppins",
  fontSize: 48,
  textSizePercent: 100,
  bold: true,
  italic: false,
  uppercase: false,
  color: "#FFFFFF",
  activeWordHighlight: true,
  activeWordColor: "#FACC15",
  background: true,
  backgroundColor: "#000000",
  backgroundOpacity: 0.72,
  outlineWidth: 2,
  shadowDepth: 1,
  position: "bottom",
  alignment: "center",
  marginV: 64,
  positionX: 50,
  positionY: 82,
  kickerAlignment: "left",
  headlineAlignment: "center",
  tailAlignment: "right",
  kickerX: 4,
  kickerY: 50,
  headlineX: 50,
  headlineY: 50,
  tailX: 96,
  tailY: 50,
  maxWordsPerLine: 4,
  wordsPerCaption: 5,
  smallTextScale: 100,
  animationEnabled: true,
  animationSpeed: 1,
  animationIntensity: 1,
  autoEmphasis: false,
  rtl: false,
  animationConfig: DEFAULT_ANIMATION_CONFIG,
};

export const CAPTION_STYLE_PRESETS: Array<{ name: string; style: Partial<CaptionStyle> }> = [
  {
    name: "Clean Creator",
    style: {
      fontFamily: "Poppins",
      fontSize: 48,
      bold: true,
      italic: false,
      uppercase: false,
      color: "#FFFFFF",
      activeWordHighlight: true,
      activeWordColor: "#4ADE80",
      background: true,
      backgroundColor: "#000000",
      backgroundOpacity: 0.72,
      outlineWidth: 2,
      shadowDepth: 1,
      position: "bottom",
      alignment: "center",
      marginV: 64,
      positionX: 50,
      positionY: 82,
    },
  },
  {
    name: "Reels Bold Yellow",
    style: {
      fontFamily: "Bebas Neue",
      fontSize: 60,
      bold: false,
      italic: false,
      uppercase: true,
      color: "#FACC15",
      activeWordHighlight: true,
      activeWordColor: "#FFFFFF",
      background: false,
      outlineWidth: 4,
      shadowDepth: 3,
      position: "bottom",
      alignment: "center",
      marginV: 90,
      positionX: 50,
      positionY: 78,
    },
  },
  {
    name: "Minimalist Pill",
    style: {
      fontFamily: "Noto Sans",
      fontSize: 42,
      bold: false,
      italic: false,
      uppercase: false,
      color: "#FFFFFF",
      activeWordHighlight: false,
      activeWordColor: "#22D3EE",
      background: true,
      backgroundColor: "#0F172A",
      backgroundOpacity: 0.85,
      outlineWidth: 1,
      shadowDepth: 0,
      position: "bottom",
      alignment: "center",
      marginV: 56,
      positionX: 50,
      positionY: 84,
    },
  },
  {
    name: "Cinema Subtitle",
    style: {
      fontFamily: "Noto Sans",
      fontSize: 44,
      bold: false,
      italic: false,
      uppercase: false,
      color: "#FEF08A",
      activeWordHighlight: false,
      activeWordColor: "#FFFFFF",
      background: false,
      outlineWidth: 3,
      shadowDepth: 2,
      position: "bottom",
      alignment: "center",
      marginV: 48,
      positionX: 50,
      positionY: 86,
    },
  },
];
