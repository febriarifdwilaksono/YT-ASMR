import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { kieCredits } from "@/lib/server/kie";
import { claudeCheck } from "@/lib/server/claude";
import { metaCheck } from "@/lib/server/meta";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const s = await db.settings(await wsOf(req, "Owner")); const { service } = await req.json();
  const check = async (url: string, init: RequestInit = {}) => { const r = await fetch(url, init); return { ok: r.ok, status: r.status }; };
  let r: { ok: boolean; status: number } | null = null;
  if (service === "llm" && s.geminiKey) r = await check(`https://generativelanguage.googleapis.com/v1beta/models?key=${s.geminiKey}`);
  else if (service === "llm" && s.openaiKey) r = await check("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${s.openaiKey}` } });
  else if (service === "fal" && s.falKey) r = await check("https://queue.fal.run/fal-ai/flux/dev/requests/00000000-0000-0000-0000-000000000000/status", { headers: { Authorization: `Key ${s.falKey}` } }).then((x) => ({ ok: x.status !== 401 && x.status !== 403, status: x.status }));
  else if (service === "eleven" && s.elevenKey) r = await check("https://api.elevenlabs.io/v1/user", { headers: { "xi-api-key": s.elevenKey } });
  else if (service === "meta" && s.metaKey) { const c = await metaCheck(s.metaKey).then((x) => ({ ok: true, status: 200, models: x.models }), (e) => ({ ok: false, status: e.status || 0, error: e.message })); return json(c); }
  else if (service === "claude" && s.anthropicKey) { const c = await claudeCheck(s.anthropicKey).then((x) => ({ ok: true, status: 200, model: x.model }), (e) => ({ ok: false, status: e.status || 0, error: e.message })); return json(c); }
  else if (service === "kie" && s.kieKey) { const c = await kieCredits(s.kieKey).then((n) => ({ ok: true, status: 200, credits: n }), (e) => ({ ok: false, status: e.code || 0, error: e.message })); return json(c); }
  else if (service === "webhook" && s.webhookUrl) r = await check(s.webhookUrl, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "ping" }) });
  return json(r ?? { ok: false, status: 0, error: "No key saved" });
});
