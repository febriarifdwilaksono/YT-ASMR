import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
export const dynamic = "force-dynamic";
/** POST {id} hides an insight for the whole workspace; {reset:true} brings all back. */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const { id, reset } = await req.json();
  const cur = (await db.settings(ws)).dismissedInsights ?? [];
  await db.saveSettings(ws, { dismissedInsights: reset ? [] : Array.from(new Set([...cur, String(id)])).slice(-500) });
  return json({ ok: true });
});
