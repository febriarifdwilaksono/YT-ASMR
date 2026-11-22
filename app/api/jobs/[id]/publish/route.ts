import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { setVideoStatus, nextPrimeTime } from "@/lib/server/youtube";
export const dynamic = "force-dynamic";

/**
 * Change what an uploaded video does on YouTube.
 * body { mode: "now" }               → public right away
 *      { mode: "prime" }             → scheduled for the next 21:00 New York slot
 *      { mode: "at", at: ISO string } → scheduled for that moment
 *      { mode: "private" }           → private draft again (cancels a schedule)
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  const vid = j.output?.youtubeId;
  if (!vid) return json({ error: "This video is not on YouTube yet. Use Resume / Upload first." }, 409);
  const ch = await db.channel(j.channelId);
  const creds = ch ? (await db.settings(ws)).youtube[ch.id] : undefined;
  if (!creds?.refreshToken) return json({ error: "This channel is not connected to YouTube (Settings → YouTube Accounts)." }, 409);
  const b = await req.json().catch(() => ({}));
  let at: Date | undefined;
  if (b.mode === "prime") at = nextPrimeTime();
  else if (b.mode === "at") { at = new Date(String(b.at)); if (isNaN(at.getTime())) return json({ error: "invalid date" }, 400); }
  else if (b.mode !== "now" && b.mode !== "private") return json({ error: "mode must be now, prime, at or private" }, 400);
  const st = await setVideoStatus(creds, vid, at ? { privacy: "private", publishAt: at } : { privacy: b.mode === "now" ? "public" : "private" });
  j.output = { ...j.output, privacy: st.privacyStatus as "public" | "private" | "unlisted", publishAt: st.publishAt };
  j.updatedAt = Date.now();
  await db.saveJob(j);
  return json({ ok: true, privacy: j.output.privacy, publishAt: j.output.publishAt });
});
