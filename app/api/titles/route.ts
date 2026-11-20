import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { llmText } from "@/lib/server/llm";
export const dynamic = "force-dynamic";
/** POST {channelId, title} → 3 alternative YouTube titles (Claude → Gemini → OpenAI). Editor+. */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const { channelId, title = "" } = await req.json();
  const ch = await db.channel(String(channelId));
  if (!ch || ch.workspaceId !== ws) return json({ error: "channel not found" }, 404);
  const s = await db.settings(ws);
  const prompt = `Write 3 alternative YouTube titles for a long-form ASMR video.
Channel niche: ${ch.niche}. Audience language: ${ch.language}. Current title: "${String(title).slice(0, 200)}".
Rules: max 70 characters each; lead with the outcome (sleep, focus, relax) or the strongest sound; include the duration if the current title has one; no clickbait claims, no emojis spam (at most one emoji), no quotes.
Return ONLY the 3 titles, one per line, no numbering.`;
  const r = await llmText(s, "titles", prompt);
  if (!r) return json({ error: "No AI key configured (Claude, Gemini or OpenAI) in Settings → API Keys." }, 400);
  const titles = r.text.split("\n").map((t) => t.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").replace(/^["']|["']$/g, "").trim()).filter((t) => t && t.length <= 100).slice(0, 3);
  return json({ titles, provider: r.provider, cost: r.cost });
});
