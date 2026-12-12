import type { CaptionSegment } from "@/lib/captions/types";
import type { LlmProvider, SpeechToTextProvider, SpeechToTextOptions, LlmOptions } from "./types";

export class GroqSpeechProvider implements SpeechToTextProvider {
  name = "Groq Speech";

  async transcribe(audio: Blob, options: SpeechToTextOptions): Promise<CaptionSegment[]> {
    const form = new FormData();
    form.set("file", audio, "chunk.flac");
    form.set("model", options.model);
    form.set("response_format", "verbose_json");
    form.set("timestamp_granularities[]", "segment");
    form.set("temperature", "0");
    if (options.languageHint) form.set("language", options.languageHint);
    if (options.prompt) form.set("prompt", options.prompt.slice(0, 224));

    const response = await fetch(`${options.baseUrl ?? "https://api.groq.com/openai/v1"}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(9_000),
    });
    if (!response.ok) throw new Error(`Groq transcription failed: ${response.status} ${await response.text()}`);

    const data = await response.json() as { segments?: Array<{ id?: number; start: number; end: number; text: string }> };
    return (data.segments ?? []).map((segment, index) => ({
      id: String(segment.id ?? index), start: segment.start, end: segment.end, text: segment.text.trim(),
    }));
  }
}

export class GroqLlmProvider implements LlmProvider {
  name = "Groq LLM";

  async complete(messages: Array<{ role: "system" | "user" | "assistant"; content: string }>, options: LlmOptions): Promise<string> {
    const response = await fetch(`${options.baseUrl ?? "https://api.groq.com/openai/v1"}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: options.model, messages, temperature: options.temperature ?? 0 }),
      signal: AbortSignal.timeout(9_000),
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
