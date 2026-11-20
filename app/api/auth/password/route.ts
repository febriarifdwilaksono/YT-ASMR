import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { currentUser, checkPassword, hashPassword, sessionToken, cookieOpts, COOKIE } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
/** POST {current, next}: change password while signed in; signs out every other device. */
export async function POST(req: NextRequest) {
  const u = await currentUser(req);
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { current = "", next = "" } = await req.json().catch(() => ({}));
  if (!checkPassword(String(current), u.passHash)) return NextResponse.json({ error: "Current password is wrong" }, { status: 400 });
  if (String(next).length < 8) return NextResponse.json({ error: "New password must be at least 8 characters" }, { status: 400 });
  const sessionVersion = (u.sessionVersion ?? 0) + 1;
  await db.updateUser(u.id, { passHash: hashPassword(String(next)), sessionVersion });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, sessionToken({ ...u, sessionVersion }), cookieOpts);
  return res;
}
