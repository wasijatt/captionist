import { NextResponse } from "next/server";
import { z } from "zod";
import { GroqSpeechProvider } from "@/lib/providers/groq";
import { withFallback } from "@/lib/providers/fallback";
import { buildTranscribePrompt } from "@/lib/captions/prompt";
import type { CaptionSegment } from "@/lib/captions/types";
import { getOutputFormatConfig, getSourceLanguageConfig } from "@/lib/languages";

const querySchema = z.object({
  language: z.string().default("roman-urdu"),
  outputScript: z.string().default("roman-urdu"),
  offset: z.coerce.number().min(0).max(86400).default(0),
  glossary: z.string().max(2000).optional(),
  previousText: z.string().max(1000).optional(),
  temperature: z.coerce.number().min(0).max(1).default(0),
  model: z.string().max(120).optional(),
  languageOverride: z.enum(["ur", "hi", "en", "pa"]).optional(),
  compareLanguageLocked: z.enum(["true", "false"]).default("false"),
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
      outputScript: url.searchParams.get("outputScript") ?? "roman-urdu",
      offset: url.searchParams.get("offset") ?? "0",
      glossary: url.searchParams.get("glossary") ?? "",
      previousText: typeof formPrevious === "string" ? formPrevious : (url.searchParams.get("previousText") ?? ""),
      temperature: url.searchParams.get("temperature") ?? "0",
      model: url.searchParams.get("model") ?? undefined,
      languageOverride: url.searchParams.get("languageOverride") ?? undefined,
      compareLanguageLocked: url.searchParams.get("compareLanguageLocked") ?? "false",
      autoCompare: url.searchParams.get("autoCompare") ?? "false",
    });

    const audio = form.get("audio");
    if (!(audio instanceof Blob)) return NextResponse.json({ error: "Audio chunk is required" }, { status: 400 });
    if (audio.size > 25 * 1024 * 1024) return NextResponse.json({ error: "Chunk exceeds 25 MB" }, { status: 413 });

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const sourceLanguage = getSourceLanguageConfig(options.language).id;
    const languageConfig = getSourceLanguageConfig(sourceLanguage);
    const outputConfig = getOutputFormatConfig(options.outputScript);
    if (options.languageOverride && options.languageOverride !== languageConfig.whisperLanguage) {
      const isLockedCompare = options.compareLanguageLocked === "true" && ["ur", "hi"].includes(options.languageOverride);
      if (!isLockedCompare) {
        throw new Error(`Whisper language override "${options.languageOverride}" does not match selected source language "${sourceLanguage}"`);
      }
    }
    const translationTask = options.outputScript === "english" && sourceLanguage !== "english";
    const prompt = buildTranscribePrompt({
      language: sourceLanguage,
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
                languageHint: translationTask ? undefined : langHint,
                prompt,
                temperature: 0,
                task: translationTask ? "translations" : "transcriptions",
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
                languageHint: translationTask ? undefined : langHint,
                prompt,
                temperature: 0,
                task: translationTask ? "translations" : "transcriptions",
              });
            },
          },
        ],
        2
      );
      return { segments: segs, usedModel };
    };

    if (options.autoCompare === "true" && !translationTask) {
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

      const comparedSegments = shiftSegments(chosen.segments, options.offset).map((segment) => ({
        ...segment,
        sourceLanguage,
        outputScript: options.outputScript,
      }));
      return NextResponse.json({
        model: chosen.usedModel,
        languageHint: winner,
        whisperLanguage: winner,
        outputLabel: outputConfig.label,
        autoCompareWinner: winner,
        autoCompareScores: { ur: Number(urConf.toFixed(3)), hi: Number(hiConf.toFixed(3)) },
        segments: comparedSegments,
      });
    }

    const languageHint = translationTask ? undefined : options.languageOverride ?? languageConfig.whisperLanguage;
    const { segments, usedModel } = await runWithLang(languageHint);

    console.info("[CaptionForge][transcribe]", {
      model: usedModel,
      selectedLanguage: options.language,
      languageHint: languageHint ?? "auto",
      offset: options.offset,
      temperature: options.temperature,
      segmentCount: segments.length,
    });

    const outputSegments = shiftSegments(segments, options.offset).map((segment) => ({
      ...segment,
      sourceLanguage,
      outputScript: options.outputScript,
    }));
    return NextResponse.json({
      model: usedModel,
      languageHint: languageHint ?? "auto",
      whisperLanguage: languageHint ?? languageConfig.whisperLanguage,
      outputLabel: outputConfig.label,
      segments: outputSegments,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Transcription failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}