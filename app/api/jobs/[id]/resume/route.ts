import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { enqueue } from "@/lib/server/pipeline";
import { isRunningHere } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";

/** A running job with no save for this long has lost its worker (the heartbeat saves every 60s). */
const DEAD_MS = 3 * 60e3;

/**
 * Re-queue a failed (or orphaned) job. The worker keeps everything already produced:
 * blueprint, files in data/work/<id>, in-flight kie.ai tasks, the rendered video and a finished upload.
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  if (isRunningHere(j.id)) return json({ error: "This job is still finishing its last step. Try again in a minute." }, 409);
  const orphaned = j.status === "running" && Date.now() - j.updatedAt > DEAD_MS;
  // a finished job that was never uploaded (e.g. a preview render) can be re-run: render + upload steps redo, assets are reused
  // deleted on YouTube (found by the status sync): forget the old id so the kept render is uploaded again
  if (j.status === "done" && j.output?.youtubeDeleted) { j.output = { ...j.output, youtubeId: undefined, youtubeDeleted: undefined, privacy: undefined, publishAt: undefined, shortIds: undefined }; if (j.checkpoint) { j.checkpoint.upload = undefined; j.checkpoint.shortUploads = undefined; } }
  const rerender = j.status === "done" && !j.output?.youtubeId;
  if (j.status !== "error" && !orphaned && !rerender) return json({ error: `job is ${j.status}, nothing to resume` }, 409);
  if (rerender) j.steps.forEach((s, i) => { if (i >= 3) { s.state = "pending"; s.progress = 0; } });
  const b = await req.json().catch(() => ({}));
  if (b.publish === "draft" || b.publish === "schedule") j.options.publish = b.publish; // e.g. upload a finished render as a private draft
  j.status = "queued";
  j.error = undefined;
  j.resumes = (j.resumes || 0) + 1;
  for (const s of j.steps) if (s.state !== "done") s.state = "pending";
  await db.saveJob(j);
  enqueue();
  return json({ ok: true, id: j.id, resumes: j.resumes });
});
