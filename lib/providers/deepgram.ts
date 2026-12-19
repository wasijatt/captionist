import type { CaptionSegment } from "../captions/types";
import type { SpeechToTextOptions, SpeechToTextProvider } from "./types";

export class DeepgramSpeechProvider implements SpeechToTextProvider {
  name = "Deepgram Nova Multilingual";

  async transcribe(audio: Blob, options: SpeechToTextOptions): Promise<CaptionSegment[]> {
    const url = new URL(options.baseUrl ?? "https://api.deepgram.com/v1/listen");
    url.searchParams.set("model", options.model);
    url.searchParams.set("language", options.languageHint ?? "multi");
    url.searchParams.set("smart_format", "true");
    url.searchParams.set("utterances", "true");
    url.searchParams.set("punctuate", "true");

    const response = await fetch(url.toString(), {
      method: "POST",
      headers: { Authorization: `Token ${options.apiKey}`, "Content-Type": audio.type || "application/octet-stream" },
      body: audio,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`Deepgram transcription failed: ${response.status} ${await response.text()}`);
    const data = await response.json() as {
      results?: { utterances?: Array<{ start: number; end: number; transcript: string }>; channels?: Array<{ alternatives?: Array<{ transcript?: string; words?: Array<{ word: string; start: number; end: number; confidence?: number }> }> }> };
    };

    const utterances = data.results?.utterances;
    if (utterances?.length) {
      return utterances.map((u, index) => ({ id: String(index), start: u.start, end: u.end, text: u.transcript.trim(), confidence: 0.75 }));
    }
    const alt = data.results?.channels?.[0]?.alternatives?.[0];
    if (!alt?.transcript) return [];
    const words = (alt.words ?? []).map((w) => ({ text: w.word, start: w.start, end: w.end }));
    return [{ id: "0", start: words[0]?.start ?? 0, end: words.at(-1)?.end ?? 0, text: alt.transcript.trim(), words: words.length ? words : undefined, confidence: 0.75 }];
  }
}
