import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { findNiche } from "@/lib/niches";
import { ensureScheduler } from "@/lib/server/analytics";
import { assertCanCreate } from "@/lib/server/billing";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => { ensureScheduler(); return json(await db.channels(await wsOf(req))); });
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor"); const b = await req.json();
  if (!b.name?.trim() || !findNiche(b.niche)) return json({ error: "name and a valid niche are required" }, 400);
  await assertCanCreate(ws, "channel");
  return json(await db.addChannel({ ...b, id: "c" + Date.now().toString(36), workspaceId: ws }), 201);
});
