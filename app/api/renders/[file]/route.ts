import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { currentUser } from "@/lib/server/auth";
import { LOCAL_DIR, contentType, signedUrl } from "@/lib/server/storage";
export const dynamic = "force-dynamic";

/**
 * GET /api/renders/<job>.mp4 | <job>.jpg | <job>_short1.mp4  [?download=1]
 * Always checks workspace membership first. Bucket-stored files → 302 to a 15-minute signed URL
 * (the video then streams straight from S3/R2, not through this server). Local files → streamed with Range support.
 */
export async function GET(req: NextRequest, { params }: { params: { file: string } }) {
  const name = path.basename(params.file);
  const m = name.match(/^(job_[a-z0-9]+)(_short\d+)?\.(mp4|jpg)$/);
  const u = await currentUser(req);
  const job = m ? await db.job(m[1]) : undefined;
  if (!u || !job || !(await db.role(u.id, job.workspaceId))) return new Response("Not found", { status: 404 });
  const download = req.nextUrl.searchParams.get("download") === "1";

  const key = job.output?.storage === "s3" ? job.output.keys?.[name] : undefined;
  if (key) {
    const url = await signedUrl(key, { download: download ? name : undefined });
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, no-store" } });
  }

  const file = path.join(LOCAL_DIR, name);
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const size = fs.statSync(file).size;
  const base: Record<string, string> = { "Content-Type": contentType(name), "Accept-Ranges": "bytes", ...(download ? { "Content-Disposition": `attachment; filename="${name}"` } : {}) };
  const range = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  const stream = (start: number, end: number) => fs.createReadStream(file, { start, end }) as unknown as ReadableStream;
  if (range) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } }); // unsatisfiable range
    return new Response(stream(start, end), { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  return new Response(stream(0, size - 1), { headers: { ...base, "Content-Length": String(size), "Cache-Control": "private, max-age=3600" } });
}
