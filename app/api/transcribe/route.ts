import { NextResponse } from "next/server";
import { z } from "zod";
import { GroqSpeechProvider } from "@/lib/providers/groq";

const querySchema = z.object({
  language: z.enum(["hinglish", "roman-urdu", "urdu", "hindi", "punjabi", "english", "auto"]).default("auto"),
  offset: z.coerce.number().min(0).max(86400).default(0),
  glossary: z.string().max(2000).optional(),
});

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const options = querySchema.parse({
      language: url.searchParams.get("language") ?? "auto",
      offset: url.searchParams.get("offset") ?? "0",
      glossary: url.searchParams.get("glossary") ?? "",
    });
    const form = await request.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob)) return NextResponse.json({ error: "Audio chunk is required" }, { status: 400 });
    if (audio.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Chunk exceeds 25 MB" }, { status: 413 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const languageHint = options.language === "auto" ? undefined : ({ hinglish: "hi", "roman-urdu": "ur", urdu: "ur", hindi: "hi", punjabi: "pa", english: "en" } as const)[options.language];
    const prompt = options.glossary
      ? `Hinglish or South Asian speech. Preserve names and brands: ${options.glossary}`
      : "Hinglish or South Asian mixed-language speech. Roman-script Hinglish sample: yaar ye video bohot mast hai";

    const provider = new GroqSpeechProvider();
    const segments = await provider.transcribe(audio, {
      apiKey,
      model: process.env.GROQ_STT_MODEL ?? "whisper-large-v3-turbo",
      languageHint,
      prompt,
    });
    return NextResponse.json({ segments: segments.map((segment) => ({
      ...segment,
      id: `${options.offset}-${segment.id}`,
      start: segment.start + options.offset,
      end: segment.end + options.offset,
    })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
