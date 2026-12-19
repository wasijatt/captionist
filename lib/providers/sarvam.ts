import type { CaptionSegment } from "../captions/types";
import type { SpeechToTextOptions, SpeechToTextProvider } from "./types";

export class SarvamSaarasProvider implements SpeechToTextProvider {
  name = "Sarvam Saaras";

  async transcribe(audio: Blob, options: SpeechToTextOptions): Promise<CaptionSegment[]> {
    const form = new FormData();
    form.set("file", audio, "chunk.wav");
    form.set("model", options.model || "saaras:v4");
    form.set("language_code", options.languageHint === "ur" ? "ur-IN" : options.languageHint === "en" ? "en-IN" : "hi-IN");

    const response = await fetch(options.baseUrl ?? "https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": options.apiKey },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`Sarvam transcription failed: ${response.status} ${await response.text()}`);
    const data = await response.json() as {
      transcript?: string;
      text?: string;
      timestamps?: Array<{ text: string; start: number; end: number }>;
    };
    const text = (data.transcript ?? data.text ?? "").trim();
    if (!text) return [];
    const words = (data.timestamps ?? []).map((w) => ({ text: w.text, start: w.start, end: w.end }));
    return [{ id: "0", start: words[0]?.start ?? 0, end: words.at(-1)?.end ?? 0, text, words: words.length ? words : undefined, confidence: 0.75 }];
  }
}
