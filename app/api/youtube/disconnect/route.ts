import { db } from "@/lib/server/db";
import { handle, json } from "@/lib/server/http";
import { requireWs } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
/** POST {channelId}: forget the channel's Google token and wipe synced YouTube analytics (Privacy Policy §3). Owner only. */
export const POST = handle(async (req) => {
  const { ws } = await requireWs(req, "Owner");
  const { channelId } = await req.json();
  const ch = await db.channel(String(channelId));
  if (!ch || ch.workspaceId !== ws) return json({ error: "channel not found" }, 404);
  const s = await db.settings(ws);
  const yt = { ...s.youtube }; delete yt[ch.id];
  await db.saveSettings(ws, { youtube: yt });
  await db.updateChannel(ch.id, { live: undefined, lastSync: undefined, syncError: undefined, daily: undefined, subs: 0, watchHours: 0, shortsViews90d: 0, views28d: 0, revenue28d: 0, rpm: 0, ctr: 0 });
  return json({ ok: true });
});
