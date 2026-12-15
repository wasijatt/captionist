import type { CaptionSegment, WordTiming } from "@/lib/captions/types";
import type { LlmProvider, SpeechToTextProvider, SpeechToTextOptions, LlmOptions } from "./types";

/**
 * Convert Whisper segment log-probability and no-speech probability into a 0..1 confidence score.
 */
export function computeWhisperConfidence(avgLogprob?: number, noSpeechProb?: number): number {
  const prob = typeof avgLogprob === "number" && Number.isFinite(avgLogprob)
    ? Math.exp(Math.max(-5, Math.min(0, avgLogprob)))
    : 0.75;
  const speechPenalty = typeof noSpeechProb === "number" && Number.isFinite(noSpeechProb)
    ? 1 - Math.min(0.95, Math.max(0, noSpeechProb)) * 0.85
    : 1;
  return Number(Math.max(0, Math.min(1, prob * speechPenalty)).toFixed(3));
}

export class GroqSpeechProvider implements SpeechToTextProvider {
  name = "Groq Speech";

  async transcribe(audio: Blob, options: SpeechToTextOptions): Promise<CaptionSegment[]> {
    const form = new FormData();
    form.set("file", audio, "chunk.flac");
    form.set("model", options.model);
    form.set("response_format", "verbose_json");
    form.append("timestamp_granularities[]", "segment");
    form.append("timestamp_granularities[]", "word");
    form.set("temperature", String(options.temperature ?? 0));
    if (options.languageHint) form.set("language", options.languageHint);
    if (options.prompt) form.set("prompt", options.prompt.slice(0, 700));

    const response = await fetch(`${options.baseUrl ?? "https://api.groq.com/openai/v1"}/audio/${options.task ?? "transcriptions"}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`Groq transcription failed: ${response.status} ${await response.text()}`);

    const data = await response.json() as {
      segments?: Array<{
        id?: number;
        start: number;
        end: number;
        text: string;
        avg_logprob?: number;
        no_speech_prob?: number;
      }>;
      words?: Array<{
        word: string;
        start: number;
        end: number;
      }>;
    };

    const allWords: WordTiming[] = (data.words ?? [])
      .filter((w) => w.word?.trim())
      .map((w) => ({ text: w.word.trim(), start: w.start, end: w.end }));

    return (data.segments ?? []).map((segment, index) => {
      const segWords = allWords.filter(
        (w) => w.end >= segment.start - 0.1 && w.start <= segment.end + 0.1
      );
      return {
        id: String(segment.id ?? index),
        start: segment.start,
        end: segment.end,
        text: segment.text.trim(),
        words: segWords.length ? segWords : undefined,
        avgLogprob: segment.avg_logprob,
        noSpeechProb: segment.no_speech_prob,
        confidence: computeWhisperConfidence(segment.avg_logprob, segment.no_speech_prob),
      };
    });
  }
}

export class GroqLlmProvider implements LlmProvider {
  name = "Groq LLM";

  async complete(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, options: LlmOptions): Promise<string> {
    const response = await fetch(`${options.baseUrl ?? "https://api.groq.com/openai/v1"}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: options.model, messages, temperature: options.temperature ?? 0 }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) throw new Error(`Groq LLM failed: ${response.status} ${await response.text()}`);
    const data = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? "";
  }
}

/** Generic OpenAI-compatible provider can point at a paid provider by changing base URL/model in the dashboard. */
export class OpenAiCompatibleLlmProvider extends GroqLlmProvider {
  name = "OpenAI-compatible LLM";
}
