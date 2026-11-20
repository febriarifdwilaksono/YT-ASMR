import { db, type Job } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { enqueue, STEP_NAMES } from "@/lib/server/pipeline";
import { assertCanCreate } from "@/lib/server/billing";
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
  await assertCanCreate(ws, "video", { resolution: o.resolution === "1080p" ? "1080p" : "4k", durationMin: o.durationMin === 60 ? 60 : 120 });
  const job: Job = {
    id: "job_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), workspaceId: ws, channelId: ch.id, niche: b.niche || ch.niche, prompt: String(b.prompt || "").slice(0, 4000),
    options: { durationMin: o.durationMin === 60 ? 60 : 120, scenes: o.scenes === 6 ? 6 : 4, resolution: o.resolution === "1080p" ? "1080p" : "4k", shorts: o.shorts !== false, publish: o.publish === "draft" ? "draft" : "schedule" },
    status: "queued", steps: STEP_NAMES.map((name) => ({ name, state: "pending", progress: 0 })), logs: [], cost: 0, createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.addJob(job); enqueue();
  return json(job, 201);
});
