import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const GET = handle(async (req, { params }) => {
  const ws = await wsOf(req);
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  return json(j);
});
