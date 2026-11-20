import fs from "fs";
import path from "path";
import { S3Client, HeadBucketCommand, GetObjectCommand, DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * Where finished renders live.
 *  - "local": data/renders on this machine (single server / dev)
 *  - "s3":    any S3-compatible bucket — AWS S3, Cloudflare R2, MinIO, Backblaze B2, Wasabi…
 * Enabled by S3_BUCKET. For R2 set S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com and S3_REGION=auto.
 */
export const LOCAL_DIR = path.join(process.cwd(), "data", "renders");
export const storageKind = (): "s3" | "local" => (process.env.S3_BUCKET ? "s3" : "local");

const g = globalThis as unknown as { __s3?: S3Client };
function s3() {
  if (!g.__s3) {
    g.__s3 = new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "1",
      credentials: process.env.S3_ACCESS_KEY_ID ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "" } : undefined,
    });
  }
  return g.__s3;
}
const bucket = () => process.env.S3_BUCKET!;
const prefix = () => (process.env.S3_PREFIX || "renders").replace(/\/+$/, "");
/** Object key layout: renders/<workspace>/<job>/<file> — easy to apply lifecycle rules or wipe a workspace. */
export const keyFor = (workspaceId: string, jobId: string, file: string) => `${prefix()}/${workspaceId}/${jobId}/${path.basename(file)}`;

const TYPES: Record<string, string> = { ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png", ".json": "application/json" };
export const contentType = (f: string) => TYPES[path.extname(f).toLowerCase()] || "application/octet-stream";

/** Multipart upload (16MB parts, 4 in parallel) — handles 10GB+ 4K renders without loading them in memory. */
export async function putFile(localFile: string, key: string, onProgress?: (pct: number) => void) {
  const size = fs.statSync(localFile).size;
  const up = new Upload({
    client: s3(), queueSize: 4, partSize: 16 * 1024 * 1024, leavePartsOnError: false,
    params: { Bucket: bucket(), Key: key, Body: fs.createReadStream(localFile), ContentType: contentType(localFile), ContentLength: size, CacheControl: "private, max-age=86400" },
  });
  if (onProgress) up.on("httpUploadProgress", (p) => p.loaded && onProgress((p.loaded / size) * 100));
  await up.done();
  return { key, size };
}

/** Short-lived signed GET URL (default 15 min). `download` adds a Content-Disposition so the browser saves the file. */
export async function signedUrl(key: string, opts: { ttlSec?: number; download?: string } = {}) {
  return getSignedUrl(s3(), new GetObjectCommand({
    Bucket: bucket(), Key: key,
    ...(opts.download ? { ResponseContentDisposition: `attachment; filename="${opts.download.replace(/"/g, "")}"` } : {}),
  }), { expiresIn: opts.ttlSec ?? 900 });
}

/** Remove every object of one job (e.g. when a job is deleted). */
export async function deleteJobFiles(workspaceId: string, jobId: string) {
  if (storageKind() === "local") {
    for (const f of fs.existsSync(LOCAL_DIR) ? fs.readdirSync(LOCAL_DIR) : []) if (f.startsWith(jobId)) fs.unlinkSync(path.join(LOCAL_DIR, f));
    return;
  }
  const list = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: `${prefix()}/${workspaceId}/${jobId}/` }));
  const objs = (list.Contents || []).map((o) => ({ Key: o.Key! }));
  if (objs.length) await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: objs } }));
}

/** Connectivity check for the settings page / startup log. */
export async function storageHealth() {
  if (storageKind() === "local") return { kind: "local" as const, ok: true, detail: LOCAL_DIR };
  try {
    await s3().send(new HeadBucketCommand({ Bucket: bucket() }));
    return { kind: "s3" as const, ok: true, detail: `${bucket()}${process.env.S3_ENDPOINT ? " @ " + new URL(process.env.S3_ENDPOINT).host : ""}` };
  } catch (e) {
    return { kind: "s3" as const, ok: false, detail: `${bucket()}: ${(e as Error).name} ${(e as Error).message}`.slice(0, 200) };
  }
}
