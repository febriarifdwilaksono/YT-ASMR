import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { HttpError } from "@/lib/server/auth";
import { kindOf, uploadPath } from "@/lib/server/uploads";
export const dynamic = "force-dynamic";
const own = async (req: NextRequest, id: string, min: "Viewer" | "Editor" = "Editor") => {
  const ws = await wsOf(req, min);
  const c = await db.channel(id);
  if (!c || c.workspaceId !== ws) throw new HttpError(404, "channel not found");
  return c;
};
export const GET = handle(async (req, { params }) => json(await own(req, params.id, "Viewer")));
export const PATCH = handle(async (req, { params }) => {
  const c = await own(req, params.id);
  const { id: _i, workspaceId: _w, ...patch } = await req.json();
  // watermark: name up to 40 characters; logo must be an image uploaded to this workspace ("" = remove)
  if ("brandName" in patch) patch.brandName = String(patch.brandName ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if ("brandLogo" in patch) {
    patch.brandLogo = String(patch.brandLogo ?? "");
    if (patch.brandLogo && (kindOf(patch.brandLogo) !== "image" || !uploadPath(c.workspaceId, patch.brandLogo))) throw new HttpError(400, "Logo must be an uploaded image (png, jpg, webp).");
  }
  return json(await db.updateChannel(params.id, patch));
});
export const DELETE = handle(async (req, { params }) => {
  const c = await own(req, params.id);
  const busy = (await db.jobs(c.workspaceId, 500)).filter((j) => j.channelId === c.id && (j.status === "queued" || j.status === "running")).length;
  if (busy) return json({ error: `This channel has ${busy} video(s) queued or rendering. Stop or cancel them first.` }, 409);
  await db.deleteChannel(params.id); return json({ ok: true });
});
