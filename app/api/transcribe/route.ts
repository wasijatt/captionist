import { NextResponse } from "next/server";
import { z } from "zod";
import { GroqSpeechProvider } from "@/lib/providers/groq";
import { withFallback } from "@/lib/providers/fallback";
import { buildTranscribePrompt, WHISPER_LANGUAGE_MAP } from "@/lib/captions/prompt";

const querySchema = z.object({
  language: z.enum(["hinglish", "roman-urdu", "urdu", "hindi", "punjabi", "english", "auto"]).default("auto"),
  offset: z.coerce.number().min(0).max(86400).default(0),
  glossary: z.string().max(2000).optional(),
  previousText: z.string().max(1000).optional(),
  temperature: z.coerce.number().min(0).max(1).default(0),
  model: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const form = await request.formData();
    const formPrevious = form.get("previousText");
    const options = querySchema.parse({
      language: url.searchParams.get("language") ?? "auto",
      offset: url.searchParams.get("offset") ?? "0",
      glossary: url.searchParams.get("glossary") ?? "",
      previousText: typeof formPrevious === "string" ? formPrevious : (url.searchParams.get("previousText") ?? ""),
      temperature: url.searchParams.get("temperature") ?? "0",
      model: url.searchParams.get("model") ?? undefined,
    });

    const audio = form.get("audio");
    if (!(audio instanceof Blob)) return NextResponse.json({ error: "Audio chunk is required" }, { status: 400 });
    if (audio.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Chunk exceeds 25 MB" }, { status: 413 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const languageHint = options.language === "auto" ? undefined : WHISPER_LANGUAGE_MAP[options.language];
    const prompt = buildTranscribePrompt({
      language: options.language,
      glossary: options.glossary,
      previousText: options.previousText,
    });

    const primaryModel = options.model || process.env.GROQ_STT_MODEL || "whisper-large-v3";
    const fallbackModel = primaryModel === "whisper-large-v3-turbo" ? "whisper-large-v3" : "whisper-large-v3-turbo";

    const provider = new GroqSpeechProvider();
    let usedModel = primaryModel;
    const segments = await withFallback([
      {
        name: primaryModel,
        call: async () => {
          usedModel = primaryModel;
          return provider.transcribe(audio, {
            apiKey,
            model: primaryModel,
            languageHint,
            prompt,
            temperature: options.temperature,
          });
        },
      },
      {
        name: fallbackModel,
        call: async () => {
          usedModel = fallbackModel;
          return provider.transcribe(audio, {
            apiKey,
            model: fallbackModel,
            languageHint,
            prompt,
            temperature: options.temperature,
          });
        },
      },
    ], 2);

    console.info("[CaptionForge][transcribe]", {
      model: usedModel,
      languageHint: languageHint ?? "auto",
      offset: options.offset,
      temperature: options.temperature,
      segmentCount: segments.length,
    });

    return NextResponse.json({
      model: usedModel,
      segments: segments.map((segment) => ({
        ...segment,
        id: `${options.offset}-${segment.id}`,
        start: Number((segment.start + options.offset).toFixed(3)),
        end: Number((segment.end + options.offset).toFixed(3)),
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
