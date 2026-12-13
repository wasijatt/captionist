import { NextResponse } from "next/server";
import { z } from "zod";
import { GroqSpeechProvider } from "@/lib/providers/groq";
import { withFallback } from "@/lib/providers/fallback";
import { buildTranscribePrompt, WHISPER_LANGUAGE_MAP } from "@/lib/captions/prompt";
import type { CaptionSegment } from "@/lib/captions/types";

const querySchema = z.object({
  language: z.enum(["roman-urdu", "hinglish", "urdu", "hindi", "punjabi", "english", "auto"]).default("roman-urdu"),
  offset: z.coerce.number().min(0).max(86400).default(0),
  glossary: z.string().max(2000).optional(),
  previousText: z.string().max(1000).optional(),
  temperature: z.coerce.number().min(0).max(1).default(0),
  model: z.string().max(120).optional(),
  languageOverride: z.enum(["ur", "hi", "en", "pa"]).optional(),
  autoCompare: z.enum(["true", "false"]).default("false"),
});

function averageConfidence(segments: CaptionSegment[]): number {
  if (!segments.length) return 0;
  const total = segments.reduce((sum, seg) => sum + (seg.confidence ?? 0.5), 0);
  return total / segments.length;
}

function shiftSegments(segments: CaptionSegment[], offset: number): CaptionSegment[] {
  return segments.map((segment) => ({
    ...segment,
    id: `${offset}-${segment.id}`,
    start: Number((segment.start + offset).toFixed(3)),
    end: Number((segment.end + offset).toFixed(3)),
    words: segment.words?.map((w) => ({
      text: w.text,
      start: Number((w.start + offset).toFixed(3)),
      end: Number((w.end + offset).toFixed(3)),
    })),
  }));
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const form = await request.formData();
    const formPrevious = form.get("previousText");
    const options = querySchema.parse({
      language: url.searchParams.get("language") ?? "roman-urdu",
      offset: url.searchParams.get("offset") ?? "0",
      glossary: url.searchParams.get("glossary") ?? "",
      previousText: typeof formPrevious === "string" ? formPrevious : (url.searchParams.get("previousText") ?? ""),
      temperature: url.searchParams.get("temperature") ?? "0",
      model: url.searchParams.get("model") ?? undefined,
      languageOverride: url.searchParams.get("languageOverride") ?? undefined,
      autoCompare: url.searchParams.get("autoCompare") ?? "false",
    });

    const audio = form.get("audio");
    if (!(audio instanceof Blob)) return NextResponse.json({ error: "Audio chunk is required" }, { status: 400 });
    if (audio.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Chunk exceeds 25 MB" }, { status: 413 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const prompt = buildTranscribePrompt({
      language: options.language,
      glossary: options.glossary,
      previousText: options.previousText,
    });

    const primaryModel = options.model || process.env.GROQ_STT_MODEL || "whisper-large-v3";
    const fallbackModel = primaryModel === "whisper-large-v3-turbo" ? "whisper-large-v3" : "whisper-large-v3-turbo";
    const provider = new GroqSpeechProvider();

    const runWithLang = async (langHint: string | undefined) => {
      let usedModel = primaryModel;
      const segs = await withFallback(
        [
          {
            name: primaryModel,
            call: async () => {
              usedModel = primaryModel;
              return provider.transcribe(audio, {
                apiKey,
                model: primaryModel,
                languageHint: langHint,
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
                languageHint: langHint,
                prompt,
                temperature: options.temperature,
              });
            },
          },
        ],
        2
      );
      return { segments: segs, usedModel };
    };

    if (options.autoCompare === "true") {
      const [urResult, hiResult] = await Promise.all([runWithLang("ur"), runWithLang("hi")]);
      const urConf = averageConfidence(urResult.segments);
      const hiConf = averageConfidence(hiResult.segments);
      const winner = urConf >= hiConf ? "ur" : "hi";
      const chosen = winner === "ur" ? urResult : hiResult;

      console.info("[CaptionForge][transcribe][auto-compare]", {
        urConf: Number(urConf.toFixed(3)),
        hiConf: Number(hiConf.toFixed(3)),
        winner,
      });

      return NextResponse.json({
        model: chosen.usedModel,
        autoCompareWinner: winner,
        autoCompareScores: { ur: Number(urConf.toFixed(3)), hi: Number(hiConf.toFixed(3)) },
        segments: shiftSegments(chosen.segments, options.offset),
      });
    }

    const languageHint =
      options.languageOverride ?? (options.language === "auto" ? undefined : WHISPER_LANGUAGE_MAP[options.language]);
    const { segments, usedModel } = await runWithLang(languageHint);

    console.info("[CaptionForge][transcribe]", {
      model: usedModel,
      languageHint: languageHint ?? "auto",
      offset: options.offset,
      temperature: options.temperature,
      segmentCount: segments.length,
    });

    return NextResponse.json({
      model: usedModel,
      segments: shiftSegments(segments, options.offset),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
