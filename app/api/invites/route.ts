import { db } from "@/lib/server/db";
import { handle, json } from "@/lib/server/http";
import { requireWs } from "@/lib/server/auth";
import { publicInvite } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => { const { ws } = await requireWs(req, "Owner"); return json((await db.pendingInvites(ws)).map(publicInvite)); });
/** DELETE ?id=inv_… cancels a pending invite. */
export const DELETE = handle(async (req) => {
  const { ws } = await requireWs(req, "Owner");
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!(await db.pendingInvites(ws)).some((i) => i.id === id)) return json({ error: "Invite not found" }, 404);
  await db.revokeToken(id);
  return json({ ok: true });
});
