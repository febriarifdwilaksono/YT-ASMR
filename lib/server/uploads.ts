import fs from "fs";
import path from "path";
import crypto from "crypto";
import type { ManualAssets } from "./db-types";

/** User uploads (manual mode) live per workspace in data/uploads/<ws>/<id>. Ids are random + a whitelisted extension. */
export const UPLOAD_DIR = path.join(process.cwd(), "data", "uploads");
export const VIDEO_EXT = ["mp4", "mov", "webm", "mkv", "m4v"];
export const IMAGE_EXT = ["png", "jpg", "jpeg", "webp"];
export const AUDIO_EXT = ["mp3", "wav", "m4a", "ogg", "flac", "aac"];
export const MAX_UPLOAD_BYTES = 4 * 1024 ** 3; // 4 GB

const ID = /^[a-z0-9]{16}\.([a-z0-9]{2,4})$/;
export type UploadKind = "video" | "image" | "audio";

export const kindOf = (id: string): UploadKind | null => {
  const ext = id.match(ID)?.[1];
  return !ext ? null : VIDEO_EXT.includes(ext) ? "video" : IMAGE_EXT.includes(ext) ? "image" : AUDIO_EXT.includes(ext) ? "audio" : null;
};
export const newUploadId = (filename: string) => {
  const ext = path.extname(filename).slice(1).toLowerCase();
  if (![...VIDEO_EXT, ...IMAGE_EXT, ...AUDIO_EXT].includes(ext)) return null;
  return crypto.randomBytes(8).toString("hex") + "." + ext;
};
const wsDir = (ws: string) => path.join(UPLOAD_DIR, ws.replace(/[^a-zA-Z0-9_-]/g, ""));
/** Absolute path of an upload, or null if the id is malformed or the file is missing. */
export function uploadPath(ws: string, id: string) {
  if (!kindOf(id)) return null;
  const f = path.join(wsDir(ws), id);
  return fs.existsSync(f) ? f : null;
}
export function uploadTarget(ws: string, id: string) {
  fs.mkdirSync(wsDir(ws), { recursive: true });
  return path.join(wsDir(ws), id);
}

/** Keep only well-formed references to uploads that exist in this workspace and have the right kind. */
export function sanitizeManual(ws: string, m: unknown, scenes: number): ManualAssets | undefined {
  if (!m || typeof m !== "object") return undefined;
  const raw = m as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const ok = (id: unknown, kinds: UploadKind[]) => typeof id === "string" && kinds.includes(kindOf(id) as UploadKind) && !!uploadPath(ws, id);
  const db = (v: unknown, def: number) => (typeof v === "number" && isFinite(v) ? Math.max(-40, Math.min(6, v)) : def);
  const out: ManualAssets = {};
  const sc: Record<string, string> = {};
  for (const [k, id] of Object.entries(raw.scenes || {})) if (Number(k) >= 0 && Number(k) < scenes && ok(id, ["video", "image"])) sc[String(Number(k))] = id as string;
  if (Object.keys(sc).length) out.scenes = sc;
  const layers = (arr: unknown, def: number) => (Array.isArray(arr) ? arr : []).filter((x) => ok(x?.id, ["audio"])).slice(0, 20).map((x) => ({ id: x.id as string, db: db(x.db, def) }));
  const beds = layers(raw.beds, -12), triggers = layers(raw.triggers, -18);
  if (beds.length) out.beds = beds;
  if (triggers.length) out.triggers = triggers;
  if (typeof raw.aiBeds === "boolean") out.aiBeds = raw.aiBeds;
  if (typeof raw.aiTriggers === "boolean") out.aiTriggers = raw.aiTriggers;
  return Object.keys(out).length ? out : undefined;
}
