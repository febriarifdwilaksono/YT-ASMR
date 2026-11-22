import fs from "fs";
import path from "path";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { LOCAL_DIR } from "@/lib/server/storage";
import { kieMedia } from "@/lib/server/media-kie";
import { ffmpeg, probeDuration } from "@/lib/server/media";
import { sniff } from "@/lib/server/magic";
import { thumbPrompt, composeThumbnail, hookLines, subLine } from "@/lib/server/thumbnail";
import { setThumbnail } from "@/lib/server/youtube";
import { findNiche } from "@/lib/niches";
import { isRunningHere } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";

type Bp = { visual_scenes?: { image_prompt_flux: string }[]; youtube_seo_packaging?: { title?: string; thumbnail_prompt?: string; shorts_hook_caption?: string } };

/**
 * Change a video's thumbnail; it is also replaced on YouTube when the video is uploaded.
 *  JSON { mode: "text", text?, sub? } → new text on the kept picture (free)
 *  JSON { mode: "ai", text?, idea? }  → new AI picture (one image on kie.ai, ~$0.03) + text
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
    if (b.mode === "ai") {
      if (!s.kieKey) return json({ error: "A kie.ai key is needed for AI thumbnails (Settings → API Keys)." }, 400);
      let cost = 0;
      const dir = path.join(process.cwd(), "data", "work", j.id);
      fs.mkdirSync(dir, { recursive: true });
      const pic = path.join(dir, `thumb_ai_${Date.now()}.png`);
      const kie = kieMedia(s.kieKey, s.kieModels, s.kiePrices, () => {}, (usd) => { cost += usd; });
      const idea = typeof b.idea === "string" && b.idea.trim() ? b.idea.trim().slice(0, 600) : seo.thumbnail_prompt || bp.visual_scenes?.[0]?.image_prompt_flux || `${j.niche}, cinematic, atmospheric`;
      await kie.thumbnail(thumbPrompt(idea), pic);
      await ffmpeg(["-i", pic, "-vf", "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080", "-q:v", "2", base]);
      fs.rmSync(pic, { force: true });
      j.cost += cost;
      note = "new AI picture";
    } else if (!fs.existsSync(base)) {
      // older videos have no kept picture: take one from the video
      const video = path.join(LOCAL_DIR, `${j.id}.mp4`);
      if (!fs.existsSync(video)) return json({ error: "No picture to put text on (the local video was deleted). Use “New AI thumbnail” or upload your own." }, 409);
      const at = Math.min(30, (await probeDuration(video)) / 3); // short (preview) videos: a third of the way in
      await ffmpeg(["-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-vf", "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080", "-q:v", "2", base]);
      note = "frame from the video";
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
