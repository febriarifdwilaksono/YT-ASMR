/**
 * Meta Model API (api.meta.ai, docs: dev.meta.ai). OpenAI-compatible.
 *  - Muse Spark (text): POST /v1/chat/completions
 *  - Muse Image:        POST /v1/images/generations {model:"muse-image-1.0", prompt} → data[].b64_json | data[].url
 * Prices (2026-11-20): Muse Image $0.01/image (Meta pricing page); Muse Spark 1.3 $1.25 / $4.25 per 1M tokens (third-party sources).
 */
const BASE = () => (process.env.META_API_BASE || "https://api.meta.ai").replace(/\/$/, "");
export const META_TEXT_MODEL = process.env.META_TEXT_MODEL || "muse-spark-1.3";
export const META_IMAGE_MODEL = "muse-image-1.0";
const PRICE = { inPerM: 1.25, outPerM: 4.25 };

export class MetaError extends Error { constructor(msg: string, public status?: number) { super(msg); } }

async function call<T>(key: string, path: string, init: { method?: string; body?: object } = {}): Promise<T> {
  const r = await fetch(`${BASE()}${path}`, {
    method: init.method || (init.body ? "POST" : "GET"),
    headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = d.error?.message || d.message || `HTTP ${r.status}`;
    throw new MetaError(r.status === 401 ? "Meta rejected the API key (401). Check it in Settings → API Keys." : r.status === 429 ? "Meta rate limit (429), retry later." : `Meta API: ${msg}`, r.status);
  }
  return d as T;
}

/** Chat completion. Returns text + USD cost from usage. */
export async function metaChat(key: string, messages: { role: "system" | "user"; content: string }[], maxTokens = 8000) {
  const d = await call<{ choices: { message: { content: string }; finish_reason?: string }[]; usage?: { prompt_tokens: number; completion_tokens: number } }>(
    key, "/v1/chat/completions", { body: { model: META_TEXT_MODEL, messages, max_tokens: maxTokens } });
  const text = d.choices?.[0]?.message?.content ?? "";
  const u = d.usage ?? { prompt_tokens: 0, completion_tokens: 0 };
  return { text: text.trim(), finish: d.choices?.[0]?.finish_reason, cost: (u.prompt_tokens * PRICE.inPerM + u.completion_tokens * PRICE.outPerM) / 1e6 };
}

/** One image. The API documents no size/aspect parameter, so the composition is requested in the prompt. */
export async function metaImage(key: string, prompt: string, aspect = "16:9") {
  const d = await call<{ data: { b64_json?: string; url?: string }[] }>(key, "/v1/images/generations", {
    body: { model: META_IMAGE_MODEL, prompt: `${prompt}\n\nComposition: ${aspect === "16:9" ? "wide 16:9 landscape frame" : aspect}.` },
  });
  const img = d.data?.[0];
  if (!img?.b64_json && !img?.url) throw new MetaError("Muse Image returned no image");
  return { bytes: img.b64_json ? Buffer.from(img.b64_json, "base64") : null, url: img.url ?? null, cost: 0.01 };
}

/** Key check without spending tokens (OpenAI-compatible model list). */
export async function metaCheck(key: string) {
  const d = await call<{ data?: { id: string }[] }>(key, "/v1/models");
  return { ok: true, models: (d.data || []).map((m) => m.id).slice(0, 8) };
}
