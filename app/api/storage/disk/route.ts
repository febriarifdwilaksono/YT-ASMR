import fs from "fs";
import path from "path";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { dirSize, diskSpace } from "@/lib/server/disk";
import { LOCAL_DIR } from "@/lib/server/storage";
import { UPLOAD_DIR, kindOf } from "@/lib/server/uploads";
import { isRunningHere } from "@/lib/server/job-context";
export const dynamic = "force-dynamic";

const DATA = path.join(process.cwd(), "data");
const WORK = path.join(DATA, "work");
type Item = { id: string; files: string[]; bytes: number };
const size = (f: string) => { try { const s = fs.statSync(f); return s.isDirectory() ? dirSize(f) : s.size; } catch { return 0; } };
const sum = (xs: Item[]) => xs.reduce((a, x) => a + x.bytes, 0);

/** Local video files of this workspace that are safely on YouTube and older than `days`. */
async function cleanVideos(ws: string, days: number) {
  const cutoff = Date.now() - days * 864e5;
  const out: Item[] = [];
  for (const j of await db.jobs(ws, 1000)) {
    if (j.status !== "done" || !j.output?.youtubeId || j.updatedAt > cutoff) continue;
    const files = [path.join(LOCAL_DIR, `${j.id}.mp4`), ...(j.output.shorts || []).map((s) => path.join(LOCAL_DIR, path.basename(s)))].filter((f) => fs.existsSync(f));
    if (files.length) out.push({ id: j.id, files, bytes: files.reduce((a, f) => a + size(f), 0) });
  }
  return out;
}

/**
 * Work folders (data/work/<job>, the cache Resume continues from) that nothing needs right now: finished jobs,
 * deleted jobs, and failed/stopped jobs not touched for `days`. Queued or running jobs are never touched.
 */
async function cleanWork(ws: string, days: number) {
  if (!fs.existsSync(WORK)) return [];
  const cutoff = Date.now() - days * 864e5;
  const mine = new Map((await db.jobs(ws, 5000)).map((j) => [j.id, j]));
  const out: Item[] = [];
  for (const id of fs.readdirSync(WORK)) {
    if (!/^job_[a-z0-9]+$/.test(id)) continue;
    const j = mine.get(id) ?? (await db.job(id));
    if (j && j.workspaceId !== ws) continue; // another workspace's job
    if (j && (j.status === "queued" || j.status === "running" || isRunningHere(id))) continue;
    if (j && j.status === "error" && j.updatedAt > cutoff) continue; // may still be resumed
    const f = path.join(WORK, id);
    out.push({ id, files: [f], bytes: size(f) });
  }
  return out;
}

/**
 * Your uploads (manual-mode clips, sounds, images) that no queued, running or failed video and no channel logo uses,
 * uploaded more than `days` ago (fresh uploads may be about to be used in the Studio).
 */
async function cleanUploads(ws: string, days: number) {
  const dir = path.join(UPLOAD_DIR, ws.replace(/[^a-zA-Z0-9_-]/g, ""));
  if (!fs.existsSync(dir)) return [];
  const cutoff = Date.now() - days * 864e5;
  const used = new Set<string>();
  for (const j of await db.jobs(ws, 5000)) {
    if (j.status === "done") continue;
    const m = j.options.manual;
    for (const id of [...Object.values(m?.scenes || {}), ...(m?.beds || []).map((b) => b.id), ...(m?.triggers || []).map((t) => t.id)]) used.add(id);
  }
  for (const c of await db.channels(ws)) if (c.brandLogo) used.add(c.brandLogo);
  const out: Item[] = [];
  for (const id of fs.readdirSync(dir)) {
    const f = path.join(dir, id);
    if (!kindOf(id) || used.has(id)) continue;
    try { if (fs.statSync(f).mtimeMs > cutoff) continue; } catch { continue; }
    out.push({ id, files: [f], bytes: size(f) });
  }
  return out;
}

const TARGETS = { videos: cleanVideos, work: cleanWork, uploads: cleanUploads } as const;
type Target = keyof typeof TARGETS;

/** GET → disk usage of AuraFlow's folders and what each cleanup can free. */
export const GET = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const days = Math.max(0, Number(new URL(req.url).searchParams.get("days") || 7));
  const [v, w, u] = await Promise.all([cleanVideos(ws, days), cleanWork(ws, days), cleanUploads(ws, days)]);
  return json({
    ...diskSpace(DATA),
    renders: dirSize(LOCAL_DIR), work: dirSize(WORK), uploads: dirSize(UPLOAD_DIR),
    cleanable: { days, videos: v.length, bytes: sum(v) },
    cleanWork: { items: w.length, bytes: sum(w) },
    cleanUploads: { items: u.length, bytes: sum(u) },
  });
});

/**
 * POST { target, days } → delete what that cleanup lists.
 * videos: the local MP4 and Shorts of videos on YouTube (thumbnail, job, title and YouTube link stay).
 * work: Resume cache of jobs that are done, deleted, or failed and untouched for `days`.
 * uploads: your uploaded files that nothing open uses.
 */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const b = await req.json().catch(() => ({}));
  const days = Math.max(0, Number(b.days ?? 7));
  const target: Target = b.target in TARGETS ? b.target : "videos";
  let freed = 0, items = 0;
  for (const x of await TARGETS[target](ws, days)) {
    for (const f of x.files) { try { fs.rmSync(f, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 }); } catch { continue; } }
    if (target === "videos") {
      const j = await db.job(x.id);
      if (j?.output) {
        j.output = { ...j.output, video: undefined, shorts: [] };
        if (j.checkpoint) j.checkpoint.render = undefined;
        await db.saveJob(j);
      }
    }
    freed += x.bytes; items++;
  }
  return json({ ok: true, target, items, videos: items, freed });
});
