import { NextResponse } from "next/server";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { GroqLlmProvider } from "@/lib/providers/groq";
import { parsePostprocessJson, validateAndMergePostprocess } from "@/lib/captions/postprocess";
import type { CaptionSegment } from "@/lib/captions/types";

const wordSchema = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  emphasized: z.boolean().optional(),
});

const segmentSchema = z.object({
  id: z.string(),
  start: z.number(),
  end: z.number(),
  text: z.string(),
  words: z.array(wordSchema).optional(),
  confidence: z.number().optional(),
  avgLogprob: z.number().optional(),
  noSpeechProb: z.number().optional(),
  needsReview: z.boolean().optional(),
  reviewReason: z.string().optional(),
});

const schema = z.object({
  segments: z.array(segmentSchema).max(500),
  outputScript: z.enum(["roman-urdu", "roman", "devanagari", "urdu", "english"]),
  inputLanguage: z.enum(["roman-urdu", "hinglish", "urdu", "hindi", "punjabi", "english"]).optional(),
  glossary: z.array(z.string()).max(200).optional(),
  suggestEmojis: z.boolean().optional().default(false),
});

const BATCH_SIZE = 35;

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const promptFile =
      body.outputScript === "roman-urdu" ||
      (body.outputScript === "roman" && (body.inputLanguage === "roman-urdu" || body.inputLanguage === "urdu"))
        ? "roman-urdu.md"
        : ({
            "roman-urdu": "roman-urdu.md",
            roman: "hinglish.md",
            devanagari: "hindi-devanagari.md",
            urdu: "urdu-script.md",
            english: "english.md",
          } as const)[body.outputScript];

    const scriptInstruction = await readFile(
      path.join(process.cwd(), "prompts", promptFile),
      "utf8"
    );
    const glossary = body.glossary?.length
      ? `Glossary (use these exact spellings): ${body.glossary.join(", ")}`
      : "Glossary: none";
    const emojiNote = body.suggestEmojis
      ? "Optional: you may add at most one relevant emoji at the end of key emotional or action segments."
      : "Do NOT add any emojis.";

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const provider = new GroqLlmProvider();
    const model = process.env.GROQ_LLM_MODEL ?? "llama-3.3-70b-versatile";
    const systemPrompt = `${scriptInstruction}\n\n${glossary}\n${emojiNote}\nReturn ONLY a JSON array of objects with keys id, start, end, text. Keep EVERY id and timestamp identical, and keep every segment's word count within +/-15% of its input.`;

    const finalSegments: CaptionSegment[] = [];
    const revertedIds: string[] = [];
    let retriedBatches = 0;

    for (let offset = 0; offset < body.segments.length; offset += BATCH_SIZE) {
      const batch = body.segments.slice(offset, offset + BATCH_SIZE);
      const minimalInput = batch.map(({ id, start, end, text }) => ({ id, start, end, text }));
      const userPayload = JSON.stringify(minimalInput);

      let validation = null as ReturnType<typeof validateAndMergePostprocess> | null;
      let lastFailureReason = "";

      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) retriedBatches += 1;

        const retryHint =
          attempt > 0
            ? `\nCORRECTION REQUIRED: Previous output failed validation (${lastFailureReason}). You MUST return all ${batch.length} segments with identical id, start, end, and word count within +/-15% per segment.`
            : "";

        try {
          const content = await provider.complete(
            [
              { role: "system", content: `${systemPrompt}${retryHint}` },
              { role: "user", content: userPayload },
            ],
            { apiKey, model, temperature: 0 }
          );
          const parsed = parsePostprocessJson(content);
          validation = validateAndMergePostprocess(batch, parsed);
          if (validation.validAll) break;
          lastFailureReason = validation.reasons.slice(0, 3).join("; ");
        } catch (err) {
          lastFailureReason = err instanceof Error ? err.message : "Invalid JSON response";
        }
      }

      if (validation) {
        finalSegments.push(...validation.segments);
        revertedIds.push(...validation.revertedIds);
      } else {
        finalSegments.push(...batch);
        revertedIds.push(...batch.map((seg) => seg.id));
      }
    }

    return NextResponse.json({
      segments: finalSegments,
      retriedBatches,
      revertedIds,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Post-processing failed" },
      { status: 500 }
    );
  }
}
