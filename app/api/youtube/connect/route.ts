import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { requireWs, sign } from "@/lib/server/auth";
import { appUrl } from "@/lib/server/http";
export const dynamic = "force-dynamic";

/** GET /api/youtube/connect?ws=..&channel=.. → Google consent screen */
export async function GET(req: NextRequest) {
  try {
    const { ws, user } = await requireWs(req, "Owner");
    const channel = req.nextUrl.searchParams.get("channel") || "";
    const ch = await db.channel(channel);
    if (!ch || ch.workspaceId !== ws) return NextResponse.json({ error: "channel not found" }, { status: 404 });
    const s = await db.settings(ws);
    if (!s.googleClientId || !s.googleClientSecret) return NextResponse.redirect(`${appUrl(req)}/?view=settings&yt=missing_client`);
    const q = new URLSearchParams({
      client_id: s.googleClientId, redirect_uri: `${appUrl(req)}/api/youtube/callback`, response_type: "code",
      scope: ["youtube.upload", "youtube.readonly", "youtube.force-ssl", "yt-analytics.readonly", "yt-analytics-monetary.readonly"].map((s) => `https://www.googleapis.com/auth/${s}`).join(" "),
      access_type: "offline", prompt: "consent select_account", include_granted_scopes: "true",
      state: sign({ ws, channel, uid: user.id }, 600),
    });
    return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 403 }); }
}
