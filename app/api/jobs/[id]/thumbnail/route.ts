import fs from "fs";
import path from "path";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { LOCAL_DIR } from "@/lib/server/storage";
import { ffmpeg, probeDuration } from "@/lib/server/media";
import { sniff } from "@/lib/server/magic";
import { composeThumbnail, hookLines, subLine, bestFrame } from "@/lib/server/thumbnail";
import { setThumbnail } from "@/lib/server/youtube";
import { findNiche } from "@/lib/niches";
import { isRunningHere } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";

type Bp = { visual_scenes?: { image_prompt_flux: string }[]; youtube_seo_packaging?: { title?: string; thumbnail_prompt?: string; shorts_hook_caption?: string } };

/**
 * Change a video's thumbnail; it is also replaced on YouTube when the video is uploaded.
 *  JSON { mode: "text", text?, sub? } → new text on the kept picture (free)
 *  JSON { mode: "frame", text? }      → another good frame of the video (free) + text
 *  raw image body (Content-Type image/jpeg|png|webp) → your own thumbnail, used exactly as uploaded (resized to 1280x720)
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  if (j.status === "running" || j.status === "queued" || isRunningHere(j.id)) return json({ error: "Wait until the video is finished, then change the thumbnail." }, 409);
  const s = await db.settings(ws);
  const bp = (j.blueprint || {}) as Bp;
  const seo = bp.youtube_seo_packaging || {};
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  const out = path.join(LOCAL_DIR, `${j.id}.jpg`), base = path.join(LOCAL_DIR, `${j.id}_base.jpg`);
  const ctype = req.headers.get("content-type") || "";
  let note = "";

  if (/^image\/(jpeg|png|webp)/.test(ctype)) {
    const buf = Buffer.from(await req.arrayBuffer());
    if (!buf.length || buf.length > 50 * 1024 ** 2) return json({ error: "Image must be between 1 byte and 50 MB." }, 400);
    if (sniff(buf.subarray(0, 32)) !== "image") return json({ error: "That file is not a real JPG, PNG or WebP image." }, 415); // never hand non-images to ffmpeg
    const tmp = path.join(LOCAL_DIR, `${j.id}_own.${ctype.includes("png") ? "png" : ctype.includes("webp") ? "webp" : "jpg"}`);
    fs.writeFileSync(tmp, buf);
    try { await ffmpeg(["-i", tmp, "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720", "-frames:v", "1", "-q:v", "2", out]); }
    finally { fs.rmSync(tmp, { force: true }); }
    note = "your own image";
  } else {
    const b = await req.json().catch(() => ({}));
    const text = typeof b.text === "string" && b.text.trim() ? b.text.trim().slice(0, 60) : seo.shorts_hook_caption || seo.title || j.niche;
    const sub = typeof b.sub === "string" ? b.sub.trim().slice(0, 40) : subLine(j.options.durationMin, findNiche(j.niche)?.category);
    const video = path.join(LOCAL_DIR, `${j.id}.mp4`);
    if (b.mode === "frame" || !fs.existsSync(base)) {
      // the picture always comes from the video itself: the best-looking moment (a different one each time "Other frame" is pressed)
      if (!fs.existsSync(video)) return json({ error: "No picture to put text on (the local video was deleted). Upload your own image instead." }, 409);
      const ck = (j.checkpoint ||= {});
      const used = b.mode === "frame" ? [...(ck.thumbUsed || []), ...(ck.thumbAt !== undefined ? [ck.thumbAt] : [])] : [];
      const f = await bestFrame(video, await probeDuration(video), base, used);
      ck.thumbBase = "frame"; ck.thumbAt = f.at; ck.thumbUsed = Array.from(new Set([...used, f.at])).slice(-30);
      note = `frame from the video at ${Math.floor(f.at / 60)}:${String(Math.floor(f.at % 60)).padStart(2, "0")}`;
    } else note = "new text";
    await composeThumbnail(base, out, hookLines(text), sub || undefined);
  }

  j.output = { ...j.output, thumbnail: `/api/renders/${j.id}.jpg` };
  j.updatedAt = Date.now();
  await db.saveJob(j);
  let youtube = "saved; used when the video is uploaded";
  if (j.output.youtubeId) {
    const ch = await db.channel(j.channelId);
    const creds = ch ? s.youtube[ch.id] : undefined;
    if (!creds?.refreshToken) youtube = "saved in AuraFlow; the channel is not connected, so YouTube was not updated";
    else {
      try { await setThumbnail(creds, j.output.youtubeId, out); youtube = "updated on YouTube"; }
      catch (e) { return json({ ok: true, note, error: (e as Error).message, thumbnail: `${j.output.thumbnail}?v=${j.updatedAt}` }); }
    }
  }
  return json({ ok: true, note, youtube, thumbnail: `${j.output.thumbnail}?v=${j.updatedAt}` });
});
