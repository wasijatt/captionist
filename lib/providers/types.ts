import type { CaptionSegment } from "@/lib/captions/types";

export interface SpeechToTextOptions {
  languageHint?: string;
  prompt?: string;
  model: string;
  apiKey: string;
  baseUrl?: string;
  temperature?: number;
  task?: "transcriptions" | "translations";
}

export interface LlmOptions {
  model: string;
  apiKey: string;
  baseUrl?: string;
  temperature?: number;
}

export interface SpeechToTextProvider {
  name: string;
  transcribe(audio: Blob, options: SpeechToTextOptions): Promise<CaptionSegment[]>;
}

export interface LlmProvider {
  name: string;
  complete(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, options: LlmOptions): Promise<string>;
}
