import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { hashPassword, sessionToken, cookieOpts, COOKIE } from "@/lib/server/auth";
import { hashToken, checkResetToken } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  return NextResponse.json({ valid: await checkResetToken(req.nextUrl.searchParams.get("token") || "") });
}
/** POST {token, password}: sets the password, logs out every other session, and signs this browser in. */
export async function POST(req: NextRequest) {
  const { token = "", password = "" } = await req.json().catch(() => ({}));
  if (String(password).length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  const pre = await db.tokenByHash(hashToken(String(token)));
  if (!pre || pre.kind !== "reset") return NextResponse.json({ error: "This reset link is not valid." }, { status: 400 });
  const t = await db.consumeToken(pre.tokenHash);
  if (!t) return NextResponse.json({ error: "This reset link was already used or has expired. Request a new one." }, { status: 410 });
  const u = await db.userById(t.userId!);
  if (!u) return NextResponse.json({ error: "Account no longer exists." }, { status: 410 });
  const sessionVersion = (u.sessionVersion ?? 0) + 1;
  await db.updateUser(u.id, { passHash: hashPassword(String(password)), sessionVersion });
  await db.revokeTokensFor("reset", u.email);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, sessionToken({ ...u, sessionVersion }), cookieOpts);
  return res;
}
