import { NextResponse } from "next/server";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { GroqLlmProvider } from "@/lib/providers/groq";

const schema = z.object({
  segments: z.array(z.object({ id: z.string(), start: z.number(), end: z.number(), text: z.string() })).max(80),
  outputScript: z.enum(["roman", "devanagari", "urdu", "english"]),
  glossary: z.array(z.string()).max(200).optional(),
});

export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const promptFiles = { roman: "hinglish.md", devanagari: "hindi-devanagari.md", urdu: "urdu-script.md", english: "english.md" } as const;
    const scriptInstruction = await readFile(path.join(process.cwd(), "prompts", promptFiles[body.outputScript]), "utf8");
    const glossary = body.glossary?.length ? `Glossary: ${body.glossary.join(", ")}` : "Glossary: none";
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return NextResponse.json({ error: "GROQ_API_KEY is not configured" }, { status: 503 });

    const provider = new GroqLlmProvider();
    const complete = async () => provider.complete([
      { role: "system", content: `${scriptInstruction}\n${glossary}\nReturn a JSON array of objects with id, start, end, text only.` },
      { role: "user", content: JSON.stringify(body.segments) },
    ], { apiKey, model: process.env.GROQ_LLM_MODEL ?? "llama-3.3-70b-versatile", temperature: 0 });

    let content = await complete();
    let parsed: unknown;
    try { parsed = JSON.parse(content.replace(/^```json\s*|\s*```$/g, "")); }
    catch { content = await complete(); parsed = JSON.parse(content.replace(/^```json\s*|\s*```$/g, "")); }

    const resultSchema = z.array(z.object({ id: z.string(), start: z.number(), end: z.number(), text: z.string() })).max(80);
    return NextResponse.json({ segments: resultSchema.parse(parsed) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Post-processing failed" }, { status: 500 });
  }
}
