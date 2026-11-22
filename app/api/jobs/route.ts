import { db, type Job } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { enqueue, STEP_NAMES } from "@/lib/server/pipeline";
import { assertCanCreate } from "@/lib/server/billing";
import { sanitizeManual, kindOf } from "@/lib/server/uploads";
import { videoDurationMin } from "@/lib/plans";
import { soundLayerCount } from "@/lib/sound-design";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => {
  const jobs = await db.jobs(await wsOf(req));
  return json(jobs.map(({ logs: _l, blueprint, ...j }) => ({ ...j, title: (blueprint as { youtube_seo_packaging?: { title: string } })?.youtube_seo_packaging?.title })));
});
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor"); const b = await req.json();
  const ch = await db.channel(b.channelId);
  if (!ch || ch.workspaceId !== ws) return json({ error: "channel not found" }, 404);
  const o = b.options ?? {};
  const nScenes = o.scenes === 6 ? 6 : 4;
  const manual = sanitizeManual(ws, o.manual, nScenes);
  // AI visuals off: every scene must have an uploaded video
  if (o.visual === "upload") {
    // at least one uploaded video; scenes without their own video reuse it (looped seamlessly to full length)
    const vids = Object.values(manual?.scenes || {}).filter((id) => kindOf(id) === "video");
    if (!vids.length) return json({ error: "AI video is off: upload at least one video (5-10 s is enough, it is looped seamlessly to the full length)." }, 400);
  }
  // the same concept again = a look-alike video on the channel (YouTube's repetitive-content risk); the UI offers a fresh one
  const prompt0 = String(b.prompt || "").trim();
  if (!b.allowRepeat && prompt0) {
    const used = (await db.jobs(ws, 60)).find((j) => j.channelId === ch.id && j.prompt.trim() === prompt0);
    if (used) return json({ error: "This exact concept was already used for another video on this channel. Generate a new concept so the videos don't look like copies.", code: "repeat_concept", usedBy: (used.blueprint as { youtube_seo_packaging?: { title?: string } } | undefined)?.youtube_seo_packaging?.title || used.id }, 409);
  }
  await assertCanCreate(ws, "video", { resolution: o.resolution === "1080p" ? "1080p" : "4k", durationMin: videoDurationMin(o.durationMin) });
  const job: Job = {
    id: "job_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), workspaceId: ws, channelId: ch.id, niche: b.niche || ch.niche, prompt: String(b.prompt || "").slice(0, 4000),
    options: { durationMin: videoDurationMin(o.durationMin), scenes: o.scenes === 6 ? 6 : 4, resolution: o.resolution === "1080p" ? "1080p" : "4k", shorts: o.shorts !== false, publish: o.publish === "draft" ? "draft" : "schedule", manual, visual: ["budget", "upload", "hybrid"].includes(o.visual) ? o.visual : "ai", encoder: ["cpu", "amd", "nvidia"].includes(o.encoder) ? o.encoder : "auto", aiThumb: false, soundLayers: soundLayerCount(o.soundLayers) },
    status: "queued", steps: STEP_NAMES.map((name) => ({ name, state: "pending", progress: 0 })), logs: [], cost: 0, createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.addJob(job); enqueue();
  return json(job, 201);
});
