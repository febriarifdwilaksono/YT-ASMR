import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { checkPassword, sessionToken, cookieOpts, COOKIE, ensureSeed } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
// NOTE: per-process limiter; with several app servers put a shared limiter (e.g. Redis or the proxy) in front.
const attempts = new Map<string, { n: number; t: number }>();
export async function POST(req: NextRequest) {
  await ensureSeed();
  const { email = "", password = "" } = await req.json().catch(() => ({}));
  const key = String(email).toLowerCase(); const a = attempts.get(key);
  if (a && a.n >= 5 && Date.now() - a.t < 10 * 60e3) return NextResponse.json({ error: "Too many attempts, try again in 10 minutes" }, { status: 429 });
  const u = await db.userByEmail(String(email));
  if (!u || !checkPassword(String(password), u.passHash)) {
    attempts.set(key, { n: (a && Date.now() - a.t < 10 * 60e3 ? a.n : 0) + 1, t: Date.now() });
    return NextResponse.json({ error: "Wrong email or password" }, { status: 401 });
  }
  attempts.delete(key);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, sessionToken(u), cookieOpts);
  return res;
}
