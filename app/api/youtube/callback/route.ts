import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { verify, currentUser } from "@/lib/server/auth";
import { appUrl } from "@/lib/server/http";
import { G } from "@/lib/server/youtube";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const back = (r: string) => NextResponse.redirect(`${appUrl(req)}/?view=settings&yt=${r}`);
  const st = verify<{ ws: string; channel: string; uid: string }>(req.nextUrl.searchParams.get("state") || undefined);
  const u = await currentUser(req);
  if (!st || !u || u.id !== st.uid || (await db.role(u.id, st.ws)) !== "Owner") return back("bad_state");
  const code = req.nextUrl.searchParams.get("code");
  if (!code) return back(req.nextUrl.searchParams.get("error") || "denied");
  const s = await db.settings(st.ws);

  const tok = await fetch(G.token, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: s.googleClientId!, client_secret: s.googleClientSecret!, redirect_uri: `${appUrl(req)}/api/youtube/callback`, grant_type: "authorization_code" }),
  }).then((r) => r.json());
  if (!tok.refresh_token) return back("no_refresh_token");

  const me = await fetch(`${G.yt}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json()).catch(() => ({}));
  const yc = me.items?.[0];
  // Prevent one YouTube channel being attached to two projects (would double-upload).
  const dup = Object.entries(s.youtube).find(([id, y]) => id !== st.channel && yc?.id && y.ytChannelId === yc.id);
  if (dup) return back("already_linked");

  await db.saveSettings(st.ws, { youtube: { ...s.youtube, [st.channel]: {
    refreshToken: tok.refresh_token, clientId: s.googleClientId, clientSecret: s.googleClientSecret,
    title: yc?.snippet?.title, ytChannelId: yc?.id, avatar: yc?.snippet?.thumbnails?.default?.url,
  } } });
  return back("ok");
}
