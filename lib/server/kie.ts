import fs from "fs";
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
  constructor(msg: string, public code?: number) { super(msg); }
}
const friendly = (code: number | undefined, msg: string) =>
  code === 401 ? "kie.ai rejected the API key (401). Check it in Settings → API Keys." :
  code === 402 ? "kie.ai: not enough credits (402). Top up at kie.ai." :
  code === 429 ? "kie.ai rate limit (429). Lower MAX_PARALLEL_JOBS or retry later." : `kie.ai: ${msg}`;

async function call<T = Record<string, unknown>>(key: string, method: "GET" | "POST", path: string, body?: object): Promise<T> {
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

/** Run a Market model to completion and return its result URLs. */
export async function runTask(key: string, model: KieModel, input: Record<string, unknown>, log: (m: string) => void, timeoutMin = 20): Promise<string[]> {
  const created = await call<{ taskId: string }>(key, "POST", "/api/v1/jobs/createTask", { model: model.id, input });
  const taskId = created?.taskId;
  if (!taskId) throw new KieError("kie.ai returned no taskId");
  log(`kie       → ${model.name} task ${taskId}`);
  const deadline = Date.now() + timeoutMin * 60e3;
  let wait = 3000, lastState = "";
  while (Date.now() < deadline) {
    await sleep(wait); wait = Math.min(wait * 1.5, 15000);
    const d = await call<{ state: string; resultJson?: string; failCode?: string; failMsg?: string }>(key, "GET", `/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`);
    if (d.state !== lastState) { lastState = d.state; if (d.state !== "success") log(`kie       … ${model.name} ${d.state}`); }
    if (d.state === "success") {
      const res = typeof d.resultJson === "string" ? JSON.parse(d.resultJson || "{}") : d.resultJson || {};
      const urls: string[] = res.resultUrls || res.result_urls || [];
      if (!urls.length) throw new KieError(`${model.name} finished without result URLs`);
      return urls;
    }
    if (d.state === "fail") throw new KieError(`${model.name} failed: ${d.failMsg || d.failCode || "unknown error"} (failed tasks are not charged)`);
  }
  throw new KieError(`${model.name} timed out after ${timeoutMin} min (task ${taskId})`);
}

/** Suno instrumental track. Response field names are not fully verified; several known shapes are accepted. */
export async function runSuno(key: string, prompt: string, log: (m: string) => void, timeoutMin = 10): Promise<string> {
  const m = modelByKey("suno-v5")!;
  const created = await call<{ taskId: string }>(key, "POST", "/api/v1/generate", { ...m.input({ prompt }), callBackUrl: process.env.KIE_CALLBACK_URL || "https://example.invalid/kie-callback" });
  log(`kie       → Suno task ${created.taskId}`);
  const deadline = Date.now() + timeoutMin * 60e3;
  while (Date.now() < deadline) {
    await sleep(8000);
    const d = await call<Record<string, any>>(key, "GET", `/api/v1/generate/record-info?taskId=${encodeURIComponent(created.taskId)}`); // eslint-disable-line @typescript-eslint/no-explicit-any
    const tracks = d?.response?.sunoData || d?.response?.data || d?.data || [];
    const url = tracks.find?.((t: Record<string, string>) => t.audioUrl || t.audio_url);
    if (url) return url.audioUrl || url.audio_url;
    if (/FAIL|ERROR/i.test(String(d?.status || d?.successFlag || ""))) throw new KieError(`Suno failed: ${d?.errorMessage || d?.status}`);
  }
  throw new KieError("Suno timed out");
}

export async function download(url: string, out: string) {
  const r = await fetch(url);
  if (!r.ok) throw new KieError(`download failed ${r.status}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return out;
}

/** Remaining credits (endpoint path not verified against docs; returns null if unavailable). */
export async function kieCredits(key: string): Promise<number | null> {
  try { const d = await call<number | { credits?: number }>(key, "GET", "/api/v1/chat/credit"); return typeof d === "number" ? d : d?.credits ?? null; }
  catch (e) { if (e instanceof KieError && (e.code === 401 || e.code === 402)) throw e; return null; } // key/credit problems must surface
}
