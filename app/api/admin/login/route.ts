import { NextResponse } from "next/server";
import { z } from "zod";
import argon2 from "argon2";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { createSession } from "@/lib/auth/session";

const schema = z.object({ email: z.string().email(), password: z.string().min(8).max(128) });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid email or password" }, { status: 400 });
  const [user] = await db.select().from(users).where(eq(users.email, parsed.data.email.toLowerCase())).limit(1);
  if (!user) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  if (!(await argon2.verify(user.passwordHash, parsed.data.password))) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  await createSession(user.id, user.email);
  return NextResponse.json({ ok: true });
}
