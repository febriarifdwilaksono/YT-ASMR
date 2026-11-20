import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { HttpError } from "@/lib/server/auth";
export const dynamic = "force-dynamic";
const own = async (req: NextRequest, id: string, min: "Viewer" | "Editor" = "Editor") => {
  const ws = await wsOf(req, min);
  const c = await db.channel(id);
  if (!c || c.workspaceId !== ws) throw new HttpError(404, "channel not found");
  return c;
};
export const GET = handle(async (req, { params }) => json(await own(req, params.id, "Viewer")));
export const PATCH = handle(async (req, { params }) => {
  await own(req, params.id);
  const { id: _i, workspaceId: _w, ...patch } = await req.json();
  return json(await db.updateChannel(params.id, patch));
});
export const DELETE = handle(async (req, { params }) => { await own(req, params.id); await db.deleteChannel(params.id); return json({ ok: true }); });
