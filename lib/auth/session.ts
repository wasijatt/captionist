import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const secret = () => new TextEncoder().encode(process.env.SESSION_SECRET ?? "development-session-secret-change-me-now");

export async function createSession(userId: number, email: string) {
  const token = await new SignJWT({ userId, email, role: "admin" }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("7d").sign(secret());
  const store = await cookies();
  store.set("captionforge_session", token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7 });
}

export async function getSession() {
  const store = await cookies();
  const token = store.get("captionforge_session")?.value;
  if (!token) return null;
  try { const { payload } = await jwtVerify(token, secret()); return payload as { userId: number; email: string; role: string }; }
  catch { return null; }
}

export async function clearSession() {
  const store = await cookies(); store.delete("captionforge_session");
}
