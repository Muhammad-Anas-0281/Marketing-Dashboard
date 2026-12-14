import { NextResponse, type NextRequest } from "next/server";
import { checkCredentials } from "@/lib/auth";
import { SESSION_COOKIE, createSessionToken, sessionHours } from "@/lib/session";

// Small brute-force brake: 8 failed attempts per IP per 10 minutes.
const failures = new Map<string, { n: number; until: number }>();
const WINDOW = 10 * 60 * 1000;

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const now = Date.now();
  const f = failures.get(ip);
  if (f && f.until > now && f.n >= 8) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { username?: unknown; password?: unknown };
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!checkCredentials(username, password)) {
    const cur = f && f.until > now ? f : { n: 0, until: now + WINDOW };
    failures.set(ip, { n: cur.n + 1, until: cur.until });
    return NextResponse.json({ error: "Wrong username or password" }, { status: 401 });
  }
  failures.delete(ip);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSessionToken(username), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.SECURE_COOKIES === "true",
    path: "/",
    maxAge: sessionHours() * 3600,
  });
  return res;
}
