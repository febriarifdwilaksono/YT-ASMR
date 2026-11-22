import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import fs from "fs";
import path from "path";
import { updateVideoMeta } from "@/lib/server/youtube";
import { isRunningHere } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";
export const GET = handle(async (req, { params }) => {
  const ws = await wsOf(req);
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  return json(j);
});

/** PATCH { title, description, tags } → saved on the job; also pushed to YouTube if the video is already uploaded. */
export const PATCH = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  const b = await req.json();
  const title = String(b.title || "").trim().slice(0, 100);
  if (!title) return json({ error: "Title is required." }, 400);
  if (/[<>]/.test(title)) return json({ error: "YouTube titles can't contain < or >." }, 400);
  const description = String(b.description || "").replace(/[<>]/g, "").slice(0, 5000); // YouTube rejects < and > in descriptions
  const tags = (Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(",")).map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 30);
  // Before the AI Director has run there is no blueprint yet: keep the edit aside and apply it on top of the blueprint later.
  j.seoOverride = { title, description, tags };
  const bp = j.blueprint as { visual_scenes?: unknown[]; youtube_seo_packaging?: Record<string, unknown> } | undefined;
  if (bp?.visual_scenes) bp.youtube_seo_packaging = { ...(bp.youtube_seo_packaging || {}), title, description, tags };
  j.updatedAt = Date.now();
  await db.saveJob(j);
  let youtube: string = "not uploaded yet: used on the next upload";
  if (j.output?.youtubeId) {
    const ch = await db.channel(j.channelId);
    const creds = ch ? (await db.settings(ws)).youtube[ch.id] : undefined;
    if (!creds?.refreshToken) youtube = "channel not connected: saved in AuraFlow only";
    else {
      try { await updateVideoMeta(creds, j.output.youtubeId, { title, description, tags }); youtube = "updated on YouTube"; }
      catch (e) { return json({ ok: true, saved: true, error: (e as Error).message }, 200); }
    }
  }
  return json({ ok: true, saved: true, youtube });
});

/**
 * DELETE → remove the job from the list for good, with its working files (data/work/<id>).
 * The rendered video in the renders folder and anything already on YouTube are kept.
 * A job that is running right now cannot be deleted (it would keep running in the background).
 */
export const DELETE = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  const live = isRunningHere(j.id) || (j.status === "running" && Date.now() - j.updatedAt < 3 * 60e3);
  if (live) return json({ error: "This job is running right now. Wait until it finishes or fails, then delete it." }, 409);
  await db.deleteJob(j.id);
  if (/^job_[a-z0-9]+$/.test(j.id)) fs.rmSync(path.join(process.cwd(), "data", "work", j.id), { recursive: true, force: true });
  return json({ ok: true });
});
