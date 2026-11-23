import { handle, json, wsOf } from "@/lib/server/http";
import { freshConcept } from "@/lib/server/concept";
import { sceneCount } from "@/lib/plans";
export const dynamic = "force-dynamic";

/**
 * POST { niche, scenes, channelId? } → { concept, source }
 * A fresh concept prompt for the niche that differs from the channel's recent videos. Never leaves the niche.
 */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const b = await req.json().catch(() => ({}));
  const niche = String(b.niche || "").slice(0, 120).trim();
  if (!niche) return json({ error: "niche required" }, 400);
  return json(await freshConcept(ws, niche, sceneCount(b.scenes), b.channelId));
});
