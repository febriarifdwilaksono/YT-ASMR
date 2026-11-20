import { handle, json, wsOf } from "@/lib/server/http";
import { db } from "@/lib/server/db";
import { syncChannel, syncWorkspace, alertCriticalInsights } from "@/lib/server/analytics";
export const dynamic = "force-dynamic";
/** POST {channelId?} → sync one channel, or every connected channel in the workspace */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const { channelId } = await req.json().catch(() => ({}));
  if (channelId) {
    const c = await db.channel(channelId);
    if (!c || c.workspaceId !== ws) return json({ error: "channel not found" }, 404);
    const channel = await syncChannel(ws, channelId);
    await alertCriticalInsights(ws);
    return json({ results: [{ id: channelId, ok: true }], channel });
  }
  const results = await syncWorkspace(ws);
  return json({ results, channels: await db.channels(ws) });
});
