import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
export const dynamic = "force-dynamic";

/**
 * Take a job out of the queue before it starts. Nothing has been paid for yet.
 * It is marked as failed with a clear reason, so it can still be started later with Resume.
 * A job that already started cannot be cancelled here (its paid kie.ai tasks would be lost mid-way).
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  if (j.status !== "queued") return json({ error: `job is ${j.status}: only queued jobs can be cancelled` }, 409);
  j.status = "error";
  j.error = "Cancelled from the queue before it started. Press Resume to put it back in the queue.";
  j.updatedAt = Date.now();
  await db.saveJob(j);
  return json({ ok: true });
});
