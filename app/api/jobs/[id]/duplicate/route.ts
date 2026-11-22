import { db, type Job } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { enqueue, STEP_NAMES } from "@/lib/server/pipeline";
import { assertCanCreate } from "@/lib/server/billing";
import { freshConcept } from "@/lib/server/concept";
export const dynamic = "force-dynamic";

/**
 * "Make another like this": a new queued job with the same channel, niche and settings (incl. uploaded assets).
 * The AI Director writes a new blueprint with a different title, so it is a new video, not a copy.
 * body { prompt? } replaces the concept; otherwise the original concept is reused.
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const src = await db.job(params.id);
  if (!src || src.workspaceId !== ws) return json({ error: "not found" }, 404);
  const b = await req.json().catch(() => ({}));
  await assertCanCreate(ws, "video", { resolution: src.options.resolution, durationMin: src.options.durationMin });
  // never the same concept twice: that makes a look-alike video
  let prompt = typeof b.prompt === "string" ? b.prompt.trim() : "";
  if (!prompt || prompt === src.prompt.trim()) prompt = (await freshConcept(ws, src.niche, src.options.scenes, src.channelId)).concept;
  const job: Job = {
    id: "job_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), workspaceId: ws, channelId: src.channelId, niche: src.niche,
    prompt: prompt.slice(0, 4000),
    options: { ...src.options }, source: "duplicate", status: "queued", steps: STEP_NAMES.map((name) => ({ name, state: "pending", progress: 0 })),
    logs: [`[${new Date().toTimeString().slice(0, 8)}] queue     ➕ duplicate of ${src.id}`], cost: 0, createdAt: Date.now(), updatedAt: Date.now(),
  };
  await db.addJob(job); enqueue();
  return json(job, 201);
});
