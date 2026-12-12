import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { providers } from "@/lib/db/schema";
import { getSession } from "@/lib/auth/session";

const schema = z.object({ name: z.string().min(1).max(80), type: z.enum(["speech-to-text", "llm"]), kind: z.enum(["groq", "openai-compatible", "custom"]), baseUrl: z.string().url(), modelName: z.string().min(1), priority: z.coerce.number().min(0).max(1000).default(100), enabled: z.boolean().default(true) });

export async function GET() {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ providers: await db.select().from(providers) });
}

export async function POST(request: Request) {
  if (!(await getSession())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = schema.parse(await request.json());
  await db.insert(providers).values({ name: body.name, type: body.type, kind: body.kind, baseUrl: body.baseUrl, modelName: body.modelName, priority: body.priority, enabled: body.enabled });
  return NextResponse.json({ ok: true });
}
