import { NextResponse } from "next/server";
import { z } from "zod";
import argon2 from "argon2";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { createSession } from "@/lib/auth/session";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const failures = new Map<string, { count: number; until: number }>();

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return NextResponse.json({ error: "Invalid request" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid request" }, { status: 403 });
    }
  }

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 400 });
  }

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const key = `${forwarded ?? "local"}:${parsed.data.email.toLowerCase()}`;
  const now = Date.now();
  const state = failures.get(key);
  if (state?.until && state.until > now) {
    return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  }

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, parsed.data.email.toLowerCase()))
    .limit(1);

  const valid = Boolean(
    user &&
      (await argon2.verify(user.passwordHash, parsed.data.password).catch(() => false))
  );

  if (!valid) {
    const nextCount = (state?.until && state.until <= now ? 0 : state?.count ?? 0) + 1;
    const until = nextCount >= 5 ? now + 15 * 60 * 1000 : 0;
    failures.set(key, { count: nextCount, until });
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }

  failures.delete(key);
  await createSession(user!.id, user!.email);
  const slug = process.env.ADMIN_ROUTE_SLUG;
  return NextResponse.json({ ok: true, redirect: slug ? `/${slug}` : "/" });
}
