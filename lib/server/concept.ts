import { db } from "./db";
import { llmText } from "./llm";
import { templateConcept, onNiche } from "@/lib/concepts";
import { profileFor } from "@/lib/sound-design";

/**
 * A fresh concept prompt for the niche that differs from the channel's recent videos and never leaves the niche.
 * Used by the "Generate new concept" button, "make another like this" and Autopilot.
 */
export async function freshConcept(ws: string, niche: string, scenes: number, channelId?: string) {
  const recent = (await db.jobs(ws, 40)).filter((j) => !channelId || j.channelId === channelId).map((j) => j.prompt).filter(Boolean).slice(0, 10);
  const s = await db.settings(ws);
  const p = profileFor(niche);

  const ask = `You write concept prompts for long-form (1-2 hour) ASMR / ambient YouTube videos where SOUND is the main product.
Niche (must stay exactly on this niche, do not drift to another niche): "${niche}"
Sound profile: ${p.label}; ${p.space}.
Write ONE new concept, 60-110 words, English, plain text only (no title, no quotes, no markdown):
- Name the niche's sound clearly and make it the star; describe a specific place, time and atmosphere that suits it.
- Mention 2-3 concrete sound details (materials, distance, what the listener hears close vs far).
- Use ONLY sounds that belong to this niche. Do not add unrelated sound sources (bells, trams, traffic, animals, birds, people, voices, music) unless the niche itself is about them. Nothing sudden or startling: it is for sleep and relaxation.
- End with exactly: "${scenes} scenes: " followed by ${scenes} short, different camera locations in that same place, comma-separated.
- Must be clearly different (place, time, weather, mood) from these recent concepts:
${recent.map((r, i) => `${i + 1}. ${r.slice(0, 200)}`).join("\n") || "(none yet)"}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await llmText(s, "brief", ask).catch(() => null);
    const text = r?.text?.replace(/^["'\s]+|["'\s]+$/g, "").replace(/\s+/g, " ").trim();
    if (text && text.length > 60 && onNiche(text, niche)) return { concept: text.slice(0, 1500), source: r!.provider as string };
  }
  return { concept: templateConcept(niche, scenes), source: "template" };
}
