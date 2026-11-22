import fs from "fs";
import path from "path";
import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { dirSize, diskSpace } from "@/lib/server/disk";
import { LOCAL_DIR } from "@/lib/server/storage";
export const dynamic = "force-dynamic";

const DATA = path.join(process.cwd(), "data");
/** Local video files of this workspace that are safely on YouTube and older than `days`. */
async function cleanable(ws: string, days: number) {
  const cutoff = Date.now() - days * 864e5;
  const out: { id: string; files: string[]; bytes: number }[] = [];
  for (const j of await db.jobs(ws, 1000)) {
    if (j.status !== "done" || !j.output?.youtubeId || j.updatedAt > cutoff) continue;
    const files = [path.join(LOCAL_DIR, `${j.id}.mp4`), ...(j.output.shorts || []).map((s) => path.join(LOCAL_DIR, path.basename(s)))].filter((f) => fs.existsSync(f));
    if (files.length) out.push({ id: j.id, files, bytes: files.reduce((a, f) => a + fs.statSync(f).size, 0) });
  }
  return out;
}

/** GET → disk usage of AuraFlow's folders and what can be freed. */
export const GET = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const days = Number(new URL(req.url).searchParams.get("days") || 7);
  const c = await cleanable(ws, days);
  return json({
    ...diskSpace(DATA),
    renders: dirSize(LOCAL_DIR), work: dirSize(path.join(DATA, "work")), uploads: dirSize(path.join(DATA, "uploads")),
    cleanable: { days, videos: c.length, bytes: c.reduce((a, x) => a + x.bytes, 0) },
  });
});

/**
 * POST { days } → delete the local MP4 and Shorts of videos that are on YouTube and older than `days`.
 * The thumbnail and the job (title, YouTube link, cost) stay; the video itself stays on YouTube.
 */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const b = await req.json().catch(() => ({}));
  const days = Math.max(0, Number(b.days ?? 7));
  let freed = 0, videos = 0;
  for (const x of await cleanable(ws, days)) {
    for (const f of x.files) fs.rmSync(f, { force: true });
    const j = await db.job(x.id);
    if (j?.output) {
      j.output = { ...j.output, video: undefined, shorts: [] };
      if (j.checkpoint) j.checkpoint.render = undefined;
      await db.saveJob(j);
    }
    freed += x.bytes; videos++;
  }
  return json({ ok: true, videos, freed });
});
