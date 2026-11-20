import { NextRequest, NextResponse } from "next/server";
import { requestPasswordReset } from "@/lib/server/accounts";
import { appUrl } from "@/lib/server/http";
export const dynamic = "force-dynamic";
/** Same response, same speed, whether or not the email exists: the work happens after we answer. */
export async function POST(req: NextRequest) {
  const { email = "" } = await req.json().catch(() => ({}));
  if (String(email).includes("@")) requestPasswordReset(String(email), appUrl(req)).catch((e) => console.error("[auth] forgot failed:", e.message));
  return NextResponse.json({ ok: true, message: "If an account exists for that email, a reset link is on its way." });
}
