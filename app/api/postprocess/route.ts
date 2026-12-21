import { NextResponse } from "next/server";
import { z } from "zod";
import { GroqLlmProvider } from "@/lib/providers/groq";
import { parsePostprocessJson, validateAndMergePostprocess } from "@/lib/captions/postprocess";
import type { CaptionSegment } from "@/lib/captions/types";
import { getOutputFormatConfig, getSourceLanguageConfig, type SourceLanguage } from "@/lib/languages";
import { loadOutputPrompt } from "@/lib/captions/prompt-loader";
import { transliterateToLatin, validateRomanOutput } from "@/lib/captions/transliteration";
import {
  applyCanonicalLexicon,
  buildLexiconPromptContext,
  getLexiconForScript,
} from "@/lib/captions/lexicon";
import { alignWordsToText } from "@/lib/captions/merge";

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
  sourceLanguage: z.string().optional(),
  outputScript: z.string().optional(),
});

const schema = z.object({
  segments: z.array(segmentSchema).max(500),
  outputScript: z.string(),
  inputLanguage: z.string(),
  glossary: z.array(z.string()).max(200).optional(),
  userDictionary: z
    .array(z.object({ wrong: z.string().min(1).max(80), right: z.string().min(1).max(80) }))
    .max(500)
    .optional(),
  suggestEmojis: z.boolean().optional().default(false),
});

const BATCH_SIZE = 35;

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const sourceConfig = getSourceLanguageConfig(body.inputLanguage);
    const outputConfig = getOutputFormatConfig(body.outputScript);
    const scriptInstruction = await loadOutputPrompt(body.outputScript);
    const userDictTerms = (body.userDictionary ?? []).map((entry) => `${entry.wrong} -> ${entry.right}`);
    const combinedGlossary = [...(body.glossary ?? []), ...userDictTerms];
    const glossary = combinedGlossary.length
      ? `Glossary (use these exact spellings): ${combinedGlossary.join(", ")}`
      : "Glossary: none";
    const emojiNote = body.suggestEmojis
      ? "Optional: you may add at most one relevant emoji at the end of key emotional or action segments."
      : "Do NOT add any emojis.";
    const wantsPairs =
      (body.outputScript === "roman-urdu" || body.outputScript === "roman") &&
      (body.inputLanguage === "urdu" || body.inputLanguage === "roman-urdu");
    const pairsHint = wantsPairs
      ? " When the source segment contains Urdu-script words, also include `pairs`: [{\"u\":\"<Urdu word>\",\"r\":\"<roman word>\"}] aligned 1:1 with the output words."
      : "";

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const provider = new GroqLlmProvider();
    const modelCandidates = Array.from(
      new Set(
        [
          process.env.GROQ_LLM_MODEL,
          "openai/gpt-oss-120b",
          "llama-3.3-70b-versatile",
        ].filter((m): m is string => Boolean(m && m.trim()))
      )
    );
    const pakistaniRoman = body.outputScript === "roman-urdu" || body.outputScript === "roman";
    const lexiconContext = buildLexiconPromptContext(body.outputScript, body.userDictionary ?? []);
    const scriptLock = pakistaniRoman
      ? "OUTPUT SCRIPT IS MANDATORY: write Pakistani Roman Urdu in Latin letters (bohat, ziyada, acha, theek, kyunke, nahi, phool, hai). Keep real English words in standard English spelling. NEVER output Devanagari or Urdu Nastaliq.\n"
      : "";
    const systemPrompt = `${scriptInstruction}\n\n${lexiconContext ? `${lexiconContext}\n\n` : ""}Source language: ${body.inputLanguage}. Output: ${outputConfig.label}.\n${glossary}\n${emojiNote}${pairsHint}\n${scriptLock}CRITICAL SPELLING RULE: Produce exact, natural, error-free spelling for every word. Keep real English words in standard English spelling and Pakistani Roman Urdu words in clean canonical spelling.\nReturn ONLY a JSON array of objects with keys id, start, end, text. Keep EVERY id and timestamp identical, and keep every segment's word count within +/-15% of its input.`;

    const finalSegments: CaptionSegment[] = [];
    const revertedIds: string[] = [];
    const warnings: string[] = [];
    let retriedBatches = 0;

    for (let offset = 0; offset < body.segments.length; offset += BATCH_SIZE) {
      const batch = body.segments.slice(offset, offset + BATCH_SIZE);
      const minimalInput = batch.map(({ id, start, end, text }) => ({ id, start, end, text }));
      const userPayload = JSON.stringify(minimalInput);

      let validation = null as ReturnType<typeof validateAndMergePostprocess> | null;
      let lastFailureReason = "";
      let semanticInvalidIds = new Set<string>();

      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) retriedBatches += 1;

        const retryHint =
          attempt > 0
            ? `\nCORRECTION REQUIRED: Previous output failed validation (${lastFailureReason}). Transliterate the source-language words only; English translations are forbidden. Return all ${batch.length} segments with identical id, start, end, and word count within +/-15% per segment.`
            : "";

        const candidateModel =
          modelCandidates[Math.min(attempt, modelCandidates.length - 1)] ??
          "llama-3.3-70b-versatile";

        try {
          const content = await provider.complete(
            [
              { role: "system", content: `${systemPrompt}${retryHint}` },
              { role: "user", content: userPayload },
            ],
            { apiKey, model: candidateModel, temperature: 0 }
          );
          const parsed = parsePostprocessJson(content);
          validation = validateAndMergePostprocess(batch, parsed);
          semanticInvalidIds = new Set(
            (body.outputScript === "roman-urdu" || body.outputScript === "roman" || body.outputScript === "roman-punjabi"
              ? validation.segments.filter((segment) => validateRomanOutput(segment.text, sourceConfig.id as SourceLanguage).length > 0)
              : [])
              .map((segment) => segment.id)
          );
          if (semanticInvalidIds.size > 0) {
            validation.validAll = false;
            validation.invalidIds.push(...semanticInvalidIds);
            lastFailureReason = `Roman script/language check failed for ${[...semanticInvalidIds].join(", ")}`;
          }
          if (validation.validAll) break;
          if (!lastFailureReason) lastFailureReason = validation.reasons.slice(0, 3).join("; ");
        } catch (err) {
          lastFailureReason = err instanceof Error ? err.message : "Invalid JSON response";
        }
      }

      if (validation) {
        const safeSegments = validation.segments.map((segment) => {
          const wasReverted = validation!.revertedIds.includes(segment.id);
          const tagged = {
            ...segment,
            sourceLanguage: body.inputLanguage,
            outputScript: body.outputScript,
            ...(wasReverted ? { needsReview: true, reviewReason: "LLM output failed structural validation; original segment retained for review" } : {}),
          };
          if (!semanticInvalidIds.has(segment.id)) return tagged;
          const original = batch.find((item) => item.id === segment.id)!;
          return {
            ...tagged,
            text: transliterateToLatin(original.text, sourceConfig.id as SourceLanguage),
            needsReview: true,
            reviewReason: "LLM output failed the Roman-script/source-language check; deterministic transliteration fallback used",
          };
        });
        finalSegments.push(...safeSegments);
        revertedIds.push(...validation.revertedIds);
        revertedIds.push(...semanticInvalidIds);
      } else {
        const isRomanOutput = body.outputScript === "roman-urdu" || body.outputScript === "roman" || body.outputScript === "roman-punjabi";
        const reason = lastFailureReason || "The language model returned no usable output after two attempts";
        warnings.push(`Batch starting at segment "${batch[0]?.id ?? offset}" used a fallback because post-processing failed: ${reason}`);
        for (const segment of batch) {
          const fallbackText = isRomanOutput
            ? transliterateToLatin(segment.text, sourceConfig.id as SourceLanguage)
            : segment.text;
          finalSegments.push({
            ...segment,
            text: fallbackText,
            sourceLanguage: body.inputLanguage,
            outputScript: body.outputScript,
            needsReview: true,
            reviewReason: `Post-processing failed after two attempts: ${reason}. ${isRomanOutput ? "Rule-based transliteration fallback used." : "Original transcript retained."}`,
          });
          revertedIds.push(segment.id);
        }
      }
    }

    const lexicon = getLexiconForScript(body.outputScript);
    const normalizedSegments = finalSegments.map((segment) => {
      const fixedText = applyCanonicalLexicon(
        segment.text,
        lexicon,
        body.userDictionary ?? [],
        false,
        body.outputScript === "roman-urdu" || body.outputScript === "roman"
      );
      if (fixedText === segment.text) return segment;
      return {
        ...segment,
        text: fixedText,
        words: alignWordsToText(fixedText, segment.start, segment.end, segment.words),
      };
    });

    return NextResponse.json({
      segments: normalizedSegments,
      retriedBatches,
      revertedIds,
      warnings,
    });
  } catch (error) {
    console.error("[Captionist][postprocess] Request failed", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Post-processing failed" },
      { status: 500 }
    );
  }
}
