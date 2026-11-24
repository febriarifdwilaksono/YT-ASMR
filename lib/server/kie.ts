import fs from "fs";
import crypto from "crypto";
import { checkStop } from "./job-context";
import { modelByKey, type KieModel } from "@/lib/kie-catalog";

/**
 * kie.ai client. One API key covers images, image-to-video and audio.
 * Market models: POST /api/v1/jobs/createTask {model, input} → taskId; GET /api/v1/jobs/recordInfo?taskId=
 *   data.state ∈ waiting|queuing|generating|success|fail; data.resultJson (JSON string) → { resultUrls: [...] }
 * Suno: POST /api/v1/generate → taskId; GET /api/v1/generate/record-info?taskId=  (response shape partly unverified)
 */
const BASE = () => (process.env.KIE_API_BASE || "https://api.kie.ai").replace(/\/$/, "");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class KieError extends Error {
  /** kind tells resume logic whether a stored task is really gone ("failed"/"notfound") or just unreachable right now */
  constructor(msg: string, public code?: number, public kind?: "failed" | "notfound" | "timeout") { super(msg); }
}
/** Network errors, 5xx and 429 are worth retrying; auth, credits and bad input are not. */
const transient = (e: unknown) => !(e instanceof KieError) || e.code === 429 || (e.code !== undefined && e.code >= 500);
const friendly = (code: number | undefined, msg: string) =>
  code === 401 ? "kie.ai rejected the API key (401). Check it in Settings → API Keys." :
  code === 402 ? "kie.ai: not enough credits (402). Top up at kie.ai." :
  code === 429 ? "kie.ai rate limit (429). Lower MAX_PARALLEL_JOBS or retry later." : `kie.ai: ${msg}`;

/** One request; GETs (polling) are retried with backoff on network errors / 5xx / 429 so a Wi-Fi blip doesn't fail the job.
 *  POST createTask is retried only on 429 (rate limited = not created), never blindly, to avoid paying twice. */
async function call<T = Record<string, unknown>>(key: string, method: "GET" | "POST", path: string, body?: object): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await callOnce<T>(key, method, path, body); }
    catch (e) {
      const retry = method === "GET" ? transient(e) : e instanceof KieError && e.code === 429;
      if (!retry || attempt >= 5) throw e;
      await sleep(Math.min(60e3, 2000 * 2 ** attempt));
    }
  }
}
async function callOnce<T>(key: string, method: "GET" | "POST", path: string, body?: object): Promise<T> {
  const r = await fetch(`${BASE()}${path}`, {
    method, headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  // kie returns HTTP 200 with {code, msg, data}; a non-200 "code" is an error too
  const code = typeof d.code === "number" ? d.code : r.status;
  if (!r.ok || code !== 200) throw new KieError(friendly(code, d.msg || d.message || `HTTP ${r.status}`), code);
  return d.data as T;
}

/** Remembers a submitted taskId across restarts so a resumed job polls it instead of paying for a new one. */
export interface TaskSlot { get(): string | undefined; set(taskId: string | undefined): void }

/** Run a Market model to completion and return its result URLs. */
/** onCreated runs once when a new (paid) task is submitted: the place to count cost, so a resumed poll is not counted twice. */
export async function runTask(key: string, model: KieModel, input: Record<string, unknown>, log: (m: string) => void, timeoutMin = 20, slot?: TaskSlot, onCreated?: () => void): Promise<string[]> {
  const prev = slot?.get();
  if (prev) {
    log(`kie       ↻ ${model.name} resuming task ${prev}`);
    try {
      return await pollTask(key, model, prev, log, timeoutMin); // caller clears the slot once the result is downloaded
    } catch (e) {
      // Only a task kie reports as failed or unknown is replaced (failed tasks are not charged). Anything else
      // (network, timeout, stop) keeps the slot and fails the step, so the next Resume polls the same paid task again.
      const k = (e as KieError).kind;
      if (k !== "failed" && k !== "notfound") throw e;
      log(`kie       ⚠ previous task ${k === "failed" ? "failed on kie.ai" : "not found"} (${(e as Error).message}), submitting a new one`);
      slot!.set(undefined);
    }
  }
  const created = await call<{ taskId: string }>(key, "POST", "/api/v1/jobs/createTask", { model: model.id, input });
  onCreated?.();
  const taskId = created?.taskId;
  if (!taskId) throw new KieError("kie.ai returned no taskId");
  log(`kie       → ${model.name} task ${taskId}`);
  slot?.set(taskId);
  return pollTask(key, model, taskId, log, timeoutMin); // caller clears the slot once the result is downloaded
}

/** Media models return {resultUrls}; Suno-style audio returns clips under response.data[] / sunoData[] with audio_url. */
function resultUrls(res: unknown): string[] {
  const r = (res || {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const direct: string[] = r.resultUrls || r.result_urls || [];
  if (direct.length) return direct;
  const clips = [r.data, r.sunoData, r.response?.data, r.response?.sunoData, r.clips].find(Array.isArray) || [];
  return clips.map((c: Record<string, string>) => c.audio_url || c.audioUrl || c.stream_audio_url || c.streamAudioUrl).filter(Boolean);
}

async function pollTask(key: string, model: KieModel, taskId: string, log: (m: string) => void, timeoutMin: number): Promise<string[]> {
  const deadline = Date.now() + timeoutMin * 60e3;
  let wait = 3000, lastState = "";
  while (Date.now() < deadline) {
    await sleep(wait); wait = Math.min(wait * 1.5, 15000);
    checkStop(); // the task keeps its slot, so Resume picks it up again without paying twice
    const d = await call<{ state: string; resultJson?: string; response?: unknown; failCode?: string; failMsg?: string } | null>(key, "GET", `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`)
      .catch((e: KieError) => { if (e.code === 404 || /not.?found|not exist|record.*null/i.test(e.message)) throw new KieError(e.message, e.code, "notfound"); throw e; });
    if (!d) throw new KieError(`task ${taskId} not found`, 404, "notfound");
    if (d.state !== lastState) { lastState = d.state; if (d.state !== "success") log(`kie       … ${model.name} ${d.state}`); }
    if (d.state === "success") {
      const res = typeof d.resultJson === "string" ? JSON.parse(d.resultJson || "{}") : d.resultJson || {};
      const urls = resultUrls(res).concat(resultUrls(d.response));
      if (!urls.length) throw new KieError(`${model.name} finished without result URLs`);
      return urls;
    }
    if (d.state === "fail") throw new KieError(`${model.name} failed: ${d.failMsg || d.failCode || "unknown error"} (failed tasks are not charged)`, undefined, "failed");
  }
  throw new KieError(`${model.name} timed out after ${timeoutMin} min (task ${taskId}). Press Resume: the same task is checked again, not paid twice.`, undefined, "timeout");
}

/** Suno instrumental track. Response field names are not fully verified; several known shapes are accepted. */
export async function runSuno(key: string, prompt: string, log: (m: string) => void, timeoutMin = 10, slot?: TaskSlot, onCreated?: () => void): Promise<string> {
  const m = modelByKey("suno-v6")!;
  let created = { taskId: slot?.get() || "" };
  if (created.taskId) log(`kie       ↻ Suno resuming task ${created.taskId}`);
  else {
    created = await call<{ taskId: string }>(key, "POST", "/api/v1/generate", { ...m.input({ prompt: prompt.slice(0, 480) }), callBackUrl: process.env.KIE_CALLBACK_URL || "https://example.invalid/kie-callback" });
    onCreated?.(); slot?.set(created.taskId);
    log(`kie       → Suno task ${created.taskId}`);
  }
  const deadline = Date.now() + timeoutMin * 60e3;
  while (Date.now() < deadline) {
    await sleep(8000);
    checkStop(); // the task id stays in its slot, so Resume picks it up again
    const d = await call<Record<string, any>>(key, "GET", `/api/v1/generate/record-info?taskId=${encodeURIComponent(created.taskId)}`) // eslint-disable-line @typescript-eslint/no-explicit-any
      .catch((e: KieError) => {
        // kie no longer knows this task (expired): forget it so the next Resume makes a new one instead of timing out forever
        if (e.code === 404 || /not.?found|not exist|record.*null/i.test(e.message)) { slot?.set(undefined); throw new KieError(`Suno task ${created.taskId} not found on kie.ai. Press Resume to make a new one.`, 404, "notfound"); }
        throw e;
      });
    const tracks = d?.response?.sunoData || d?.response?.data || d?.data || [];
    const url = tracks.find?.((t: Record<string, string>) => t.audioUrl || t.audio_url);
    if (url) return url.audioUrl || url.audio_url;
    if (/FAIL|ERROR/i.test(String(d?.status || d?.successFlag || ""))) { slot?.set(undefined); throw new KieError(`Suno failed: ${d?.errorMessage || d?.status}`, undefined, "failed"); }
  }
  throw new KieError("Suno timed out. Press Resume: the same task is checked again, not paid twice.", undefined, "timeout");
}

/** Download a result. Written to "<file>.part" and renamed when complete, so a crash never leaves a half file that
 *  later looks finished; retried on network errors (result URLs stay valid for days). */
export async function download(url: string, out: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new KieError(`download failed ${r.status}`, r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      if (!buf.length) throw new KieError("download returned an empty file", 502);
      fs.writeFileSync(out + ".part", buf);
      fs.renameSync(out + ".part", out);
      return out;
    } catch (e) {
      if (attempt >= 4 || !transient(e)) throw e;
      await sleep(3000 * 2 ** attempt);
    }
  }
}

/** Remaining credits (endpoint path not verified against docs; returns null if unavailable). */
export async function kieCredits(key: string): Promise<number | null> {
  try { const d = await call<number | { credits?: number }>(key, "GET", "/api/v1/chat/credit"); return typeof d === "number" ? d : d?.credits ?? null; }
  catch (e) { if (e instanceof KieError && (e.code === 401 || e.code === 402)) throw e; return null; } // key/credit problems must surface
}

const UPLOAD_BASE = () => process.env.KIE_UPLOAD_BASE || "https://kieai.redpandaai.co";
/** Send a local image to kie.ai's file storage (free, deleted there after 24 h) and return the URL its models can read. */
export async function uploadToKie(key: string, file: string): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(fs.readFileSync(file))], { type: "image/jpeg" }), "image.jpg");
  form.append("uploadPath", "images/keyframes");
  form.append("fileName", `${crypto.randomBytes(12).toString("hex")}.jpg`); // never the user's own file name
  const r = await fetch(`${UPLOAD_BASE()}/api/file-stream-upload`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(120e3) });
  const d = await r.json().catch(() => ({}));
  const url: unknown = d?.data?.downloadUrl ?? d?.data?.fileUrl;
  if (!r.ok || d?.code !== 200 || typeof url !== "string" || !url.startsWith("https://")) throw new KieError(friendly(d?.code ?? r.status, `image upload failed: ${d?.msg || `HTTP ${r.status}`}`), d?.code ?? r.status);
  return url;
}

/** Motion prompt for the user's own picture: the Director has not seen it, so its idea is only a hint. */
export const ownImageMotion = (hint: string) =>
  `Bring this picture gently to life. Only things already visible move, naturally and calmly (water, rain, leaves, flames, mist, steam, clouds, light). Keep the composition, objects and colors exactly; nothing new appears. Static locked camera, no pan, no zoom. Motion idea, only where it fits the picture: ${hint}`.slice(0, 1400);
