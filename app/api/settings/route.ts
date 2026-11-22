import { db, type Settings } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { modelByKey } from "@/lib/kie-catalog";
export const dynamic = "force-dynamic";
const KEYS = ["geminiKey", "openaiKey", "falKey", "elevenKey", "googleClientSecret", "kieKey", "anthropicKey", "metaKey"] as const;
const mask = ({ notify: _n, ...s }: Settings) => ({ ...s, ...Object.fromEntries(KEYS.map((k) => [k, s[k] ? "••••" + s[k]!.slice(-4) : ""])),
  youtube: Object.fromEntries(Object.entries(s.youtube || {}).map(([id, y]) => [id, { connected: !!y.refreshToken, title: y.title, avatar: y.avatar }])) });
export const GET = handle(async (req) => json(mask(await db.settings(await wsOf(req, "Editor")))));
export const PUT = handle(async (req) => {
  const ws = await wsOf(req, "Owner"); const b = await req.json(); const patch: Partial<Settings> = {};
  for (const k of KEYS) if (typeof b[k] === "string" && !b[k].startsWith("••••")) patch[k] = b[k].trim() || undefined;
  for (const k of ["webhookUrl", "llmModel", "imageModel", "videoModel", "googleClientId"] as const) if (typeof b[k] === "string") patch[k] = b[k].trim();
  if (typeof b.previewMode === "boolean") patch.previewMode = b.previewMode;
  if (b.textPrimary === "claude" || b.textPrimary === "meta") patch.textPrimary = b.textPrimary;
  if (b.kieModels && typeof b.kieModels === "object") {
    const sel: Record<string, string> = {};
    for (const [mod, k] of Object.entries(b.kieModels)) { const m = modelByKey(String(k)); if (m && (m.modality === mod || (mod === "thumb" && m.modality === "image"))) sel[mod] = m.key; }
    patch.kieModels = { ...((await db.settings(ws)).kieModels || {}), ...sel };
  }
  if (b.claudeTasks && typeof b.claudeTasks === "object") {
    const MODELS = ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5"], EFFORTS = ["low", "medium", "high"];
    const cur = { ...((await db.settings(ws)).claudeTasks || {}) } as NonNullable<Settings["claudeTasks"]>;
    for (const t of ["director", "brief", "titles"] as const) {
      const v = b.claudeTasks[t]; if (!v) continue;
      if (MODELS.includes(v.model) && EFFORTS.includes(v.effort)) cur[t] = { model: v.model, effort: v.effort };
    }
    patch.claudeTasks = cur;
  }
  if (b.kiePrices && typeof b.kiePrices === "object") {
    const cur = { ...((await db.settings(ws)).kiePrices || {}) };
    for (const [k, v] of Object.entries(b.kiePrices)) { if (!modelByKey(k)) continue; if (v === null || v === "") delete cur[k]; else if (Number(v) >= 0) cur[k] = Number(v); }
    patch.kiePrices = cur;
  }
  if (b.youtube && typeof b.youtube === "object") patch.youtube = { ...(await db.settings(ws)).youtube, ...b.youtube };
  return json(mask(await db.saveSettings(ws, patch)));
});
