import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { requestStop } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";

/**
 * Stop a running job. Its ffmpeg processes end now and the worker stops at the next safe point.
 * Finished files, downloaded assets and submitted kie.ai tasks are kept, so Resume continues without paying twice.
 * A job whose worker is already gone (server restart) is marked failed right away so it can be resumed.
 */
export const POST = handle(async (req, { params }) => {
  const ws = await wsOf(req, "Editor");
  const j = await db.job(params.id);
  if (!j || j.workspaceId !== ws) return json({ error: "not found" }, 404);
  if (j.status !== "running") return json({ error: `job is ${j.status}: only a running job can be stopped` }, 409);
  j.stopRequested = true;
  if (!requestStop(j.id)) { // no worker in this process holds it
    j.status = "error"; j.stopRequested = false;
    j.error = "Stopped (its worker was no longer running). Press Resume to continue from where it was.";
  }
  j.updatedAt = Date.now();
  await db.saveJob(j);
  return json({ ok: true });
});
