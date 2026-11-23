import fs from "fs";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { handle, json, wsOf } from "@/lib/server/http";
import { newUploadId, uploadTarget, kindOf, uploadPath, MAX_UPLOAD_BYTES } from "@/lib/server/uploads";
import { probeDuration } from "@/lib/server/media";
import { sniffMatches } from "@/lib/server/magic";
export const dynamic = "force-dynamic";

/**
 * Manual mode upload. Body = raw file bytes, header x-filename = original name (for the extension).
 * Streamed to disk so multi-GB clips don't sit in memory. Returns { id, kind, name, size }.
 */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const name = decodeURIComponent(req.headers.get("x-filename") || "");
  const id = newUploadId(name);
  if (!id) return json({ error: "Unsupported file type. Use video (mp4, mov, webm, mkv), image (png, jpg, webp) or audio (mp3, wav, m4a, ogg, flac)." }, 415);
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_UPLOAD_BYTES) return json({ error: "File too large (max 4 GB)." }, 413);
  if (!req.body) return json({ error: "empty body" }, 400);
  const target = uploadTarget(ws, id);
  let size = 0;
  const counted = Readable.fromWeb(req.body as import("stream/web").ReadableStream).on("data", (c: Buffer) => {
    size += c.length;
    if (size > MAX_UPLOAD_BYTES) counted.destroy(new Error("File too large (max 4 GB)."));
  });
  try { await pipeline(counted, fs.createWriteStream(target)); }
  catch (e) { fs.rmSync(target, { force: true }); throw e; }
  if (!size) { fs.rmSync(target, { force: true }); return json({ error: "empty file" }, 400); }
  const kind = kindOf(id);
  // the bytes must really be that kind of media before ffprobe/ffmpeg ever read it
  if (!kind || !sniffMatches(target, kind)) { fs.rmSync(target, { force: true }); return json({ error: `This file is not a real ${kind || "media"} file (its content doesn't match the .${id.split(".").pop()} extension).` }, 415); }
  const duration = kind === "image" ? undefined : await probeDuration(target); // seconds, shown in the UI (loop count)
  return json({ id, kind, name, size, duration }, 201);
});

/** GET ?id=<upload id> → an uploaded image of this workspace (logo preview). Images only. */
export const GET = handle(async (req) => {
  const ws = await wsOf(req, "Viewer");
  const id = req.nextUrl.searchParams.get("id") || "";
  const f = kindOf(id) === "image" ? uploadPath(ws, id) : null;
  if (!f) return json({ error: "not found" }, 404);
  const ext = id.split(".").pop();
  const type = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return new Response(fs.readFileSync(f), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
});
