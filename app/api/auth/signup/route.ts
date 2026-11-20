import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { hashPassword, sessionToken, cookieOpts, COOKIE, ensureSeed } from "@/lib/server/auth";
import { lookupInvite, acceptInvite } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  await ensureSeed();
  const { email = "", password = "", name = "", workspace = "", inviteToken = "" } = await req.json().catch(() => ({}));
  const e = String(email).toLowerCase().trim();
  // An invitation lets people sign up even when public sign-up is disabled, but only with the invited email.
  const inv = inviteToken ? await lookupInvite(String(inviteToken)) : null;
  if (inv && inv.state !== "valid") return NextResponse.json({ error: "This invitation is no longer valid. Ask the workspace owner for a new one." }, { status: 410 });
  if (inv && inv.email !== e) return NextResponse.json({ error: `This invitation is for ${inv.email}.` }, { status: 403 });
  if (!inv && process.env.DISABLE_SIGNUP) return NextResponse.json({ error: "Sign-up is disabled" }, { status: 403 });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
  if (String(password).length < 8) return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  if (await db.userByEmail(e)) return NextResponse.json({ error: "Email already registered" }, { status: 409 });
  let u;
  try {
    u = await db.addUser({ id: "u_" + crypto.randomBytes(6).toString("hex"), email: e, name: String(name).trim() || e.split("@")[0], passHash: hashPassword(String(password)), createdAt: Date.now() });
  } catch { return NextResponse.json({ error: "Email already registered" }, { status: 409 }); } // unique-constraint race
  if (inv) await acceptInvite(String(inviteToken), u); // join the inviting workspace instead of creating one
  else {
    const w = await db.addWorkspace({ id: "w_" + crypto.randomBytes(5).toString("hex"), name: String(workspace).trim() || `${u.name}'s Studio`, plan: "Free", members: 1 });
    await db.setMember(u.id, w.id, "Owner");
  }
  const res = NextResponse.json({ ok: true }, { status: 201 });
  res.cookies.set(COOKIE, sessionToken(u), cookieOpts);
  return res;
}
