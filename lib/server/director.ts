import type { Settings } from "./db";
import { findNiche } from "@/lib/niches";
import { claudeBlueprint, BlueprintSchema } from "./claude";
import { metaChat, META_TEXT_MODEL } from "./meta";
import { claudeTask, primaryOrder } from "./llm";

export interface Blueprint {
  project_metadata: { niche_category: string; target_duration_minutes: number; use_native_video_audio: boolean; mood_keywords: string[] };
  visual_scenes: { scene_number: number; chapter_title: string; duration_minutes: number; image_prompt_flux: string; video_motion_prompt: string }[];
  audio_architecture: {
    continuous_bed: { layer_name: string; elevenlabs_sfx_prompt: string; volume_db: number }[];
    random_triggers: { trigger_name: string; elevenlabs_sfx_prompt: string; min_interval_seconds: number; max_interval_seconds: number; stereo_pan_random: boolean; volume_db: number }[];
    whisper_script: { enabled: boolean; text: string };
  };
  youtube_seo_packaging: { title: string; thumbnail_prompt: string; description: string; tags: string[]; shorts_hook_caption: string };
}

// The user's original "Executive Producer" system prompt (condensed, same rules + schema).
export const SYSTEM_PROMPT = `# ROLE & OBJECTIVE
You are an Executive Producer, Sound Designer and YouTube Growth Strategist for long-form (1-2 hour) ASMR & Ambient content. Design a complete, ready-to-execute production package for ONE ASMR video based on the user's niche.
Output ONLY valid JSON, no preamble. It is consumed by Flux (images), Veo 3.1 / Kling (video), ElevenLabs (audio) and FFmpeg.

# RULES
- Multi-Scene Architecture: exactly {SCENES} visual scenes with different locations or camera angles but one atmosphere (avoids YouTube "repetitive content" demonetization). Scene durations must sum to target_duration_minutes.
- Visual Stability: every video_motion_prompt MUST include "static locked tripod shot, seamless micro-motion, no camera pan or zoom".
- Layered Soundscape: split audio into continuous_bed (constant background) and random_triggers (short 3-8s organic sounds). If the niche is tactile/macro/food, set use_native_video_audio: true and describe synced foley in video_motion_prompt.
- Whisper/roleplay niches: whisper_script.enabled true with a short calming script; otherwise false and empty.
- All YouTube metadata in {LANGUAGE}. Title max 70 chars, keyword + emotional hook. Description: 2 keyword-rich paragraphs + full chapter timestamps + sleep/therapy audio disclaimer. 15-20 tags broad to long-tail. shorts_hook_caption 3-5 words.
- Image prompts: ultra-detailed photorealistic, cinematic lighting, 16:9, depth, sharp textures, no text/watermark.

# STRICT JSON SCHEMA
{"project_metadata":{"niche_category":"string","target_duration_minutes":120,"use_native_video_audio":false,"mood_keywords":["string"]},
"visual_scenes":[{"scene_number":1,"chapter_title":"00:00 - string","duration_minutes":30,"image_prompt_flux":"string","video_motion_prompt":"string"}],
"audio_architecture":{"continuous_bed":[{"layer_name":"string","elevenlabs_sfx_prompt":"string","volume_db":-6}],
"random_triggers":[{"trigger_name":"string","elevenlabs_sfx_prompt":"string","min_interval_seconds":45,"max_interval_seconds":180,"stereo_pan_random":true,"volume_db":-3}],
"whisper_script":{"enabled":false,"text":""}},
"youtube_seo_packaging":{"title":"string","thumbnail_prompt":"string","description":"string","tags":["string"],"shorts_hook_caption":"string"}}`;

const LOCK = "static locked tripod shot, seamless micro-motion, no camera pan or zoom";

export function validate(b: Blueprint, scenes: number, duration: number): Blueprint {
  if (!b?.visual_scenes?.length || !b.audio_architecture || !b.youtube_seo_packaging) throw new Error("Blueprint missing required sections");
  b.visual_scenes = b.visual_scenes.slice(0, scenes);
  const per = duration / b.visual_scenes.length;
  let t = 0;
  b.visual_scenes.forEach((s, i) => {
    s.scene_number = i + 1; s.duration_minutes = per;
    if (!s.video_motion_prompt.includes("locked tripod")) s.video_motion_prompt += `, ${LOCK}`;
    const ts = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.round(t % 60)).padStart(2, "0")}:00`;
    s.chapter_title = s.chapter_title.replace(/^[\d:]+\s*-\s*/, `${ts} - `); t += per;
  });
  b.project_metadata.target_duration_minutes = duration;
  const seo = b.youtube_seo_packaging;
  if (seo.title.length > 70) seo.title = seo.title.slice(0, 69).trim() + "…";
  seo.tags = Array.from(new Set(seo.tags)).slice(0, 20);
  return b;
}

export async function direct(opts: { niche: string; prompt: string; scenes: number; duration: number; language: string; brand?: string }, s: Settings, log: (m: string) => void, onCost?: (usd: number) => void): Promise<Blueprint> {
  const sys = SYSTEM_PROMPT.replace("{SCENES}", String(opts.scenes)).replace("{LANGUAGE}", opts.language);
  const user = `[INPUT_NICHE]: ${opts.niche}\n[CONCEPT]: ${opts.prompt}\n[TARGET_DURATION_MINUTES]: ${opts.duration}\n[CHANNEL_BRAND_GUIDE]: ${opts.brand || "-"}`;

  for (const p of primaryOrder(s)) {
    if (p === "claude" && s.anthropicKey) {
      const { model, effort } = claudeTask(s, "director");
      try {
        log(`director  → ${model} (Claude, effort ${effort})`);
        const r = await claudeBlueprint(s.anthropicKey, model, effort, sys, user);
        onCost?.(r.cost);
        if (r.model !== model) log(`director  ⚠ Claude rerouted to ${r.model} (refusal fallback)`);
        return validate(r.blueprint as Blueprint, opts.scenes, opts.duration);
      } catch (e) { log(`director  ⚠ Claude failed: ${(e as Error).message.slice(0, 140)} → trying next provider`); }
    }
    if (p === "meta" && s.metaKey) {
      try {
        log(`director  → ${META_TEXT_MODEL} (Meta)`);
        const r = await metaChat(s.metaKey, [{ role: "system", content: sys + "\nReturn ONLY the JSON object, no markdown fences, no commentary." }, { role: "user", content: user }], 12000);
        onCost?.(r.cost);
        const json = r.text.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
        const parsed = BlueprintSchema.parse(JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1))); // same schema as Claude's
        return validate(parsed as Blueprint, opts.scenes, opts.duration);
      } catch (e) { log(`director  ⚠ Meta failed: ${(e as Error).message.slice(0, 140)} → trying next provider`); }
    }
  }
  let raw: string | null = null;
  if (s.geminiKey) {
    log(`director  → ${s.llmModel} (Gemini)`);
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${s.llmModel}:generateContent?key=${s.geminiKey}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.9 } }),
    });
    if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 200)}`);
    raw = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? null;
  } else if (s.openaiKey) {
    log(`director  → ${s.llmModel.startsWith("gemini") ? "gpt-4.1" : s.llmModel} (OpenAI)`);
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.openaiKey}` },
      body: JSON.stringify({ model: s.llmModel.startsWith("gemini") ? "gpt-4.1" : s.llmModel, response_format: { type: "json_object" }, messages: [{ role: "system", content: sys }, { role: "user", content: user }] }),
    });
    if (!r.ok) throw new Error(`OpenAI ${r.status}: ${(await r.text()).slice(0, 200)}`);
    raw = (await r.json()).choices?.[0]?.message?.content ?? null;
  }
  if (raw) return validate(JSON.parse(raw.replace(/^```json|```$/g, "").trim()), opts.scenes, opts.duration);

  log(s.anthropicKey || s.metaKey || s.geminiKey || s.openaiKey ? "director  ⚠ no AI provider succeeded → offline template blueprint" : "director  ⚠ no LLM key → offline template blueprint");
  return validate(mockBlueprint(opts), opts.scenes, opts.duration);
}

function mockBlueprint({ niche, prompt, scenes, duration }: { niche: string; prompt: string; scenes: number; duration: number }): Blueprint {
  const n = findNiche(niche);
  const angles = ["wide establishing view", "intimate close-up", "detail macro shot", "atmospheric window view", "overhead top-down view", "low-angle cozy corner"];
  const hrs = duration >= 120 ? "2 Hours" : "1 Hour";
  return {
    project_metadata: { niche_category: n?.category ?? "Custom", target_duration_minutes: duration, use_native_video_audio: !!n?.native, mood_keywords: ["calm", "cozy", "sleep"] },
    visual_scenes: Array.from({ length: scenes }, (_, i) => ({
      scene_number: i + 1, chapter_title: `00:00 - ${niche} · Part ${i + 1}`, duration_minutes: duration / scenes,
      image_prompt_flux: `${prompt} — ${angles[i % angles.length]}, ultra-detailed photorealistic, cinematic lighting, 16:9, shallow depth of field, sharp textures, no text, no watermark`,
      video_motion_prompt: `subtle ambient motion matching ${niche.toLowerCase()}, ${LOCK}`,
    })),
    audio_architecture: {
      continuous_bed: [{ layer_name: "main bed", elevenlabs_sfx_prompt: `continuous ${niche.toLowerCase()} ambience, stereo, high fidelity, no music, no voice`, volume_db: -6 }],
      random_triggers: [{ trigger_name: "accent", elevenlabs_sfx_prompt: `short realistic ${niche.toLowerCase()} accent sound, 4 seconds`, min_interval_seconds: 45, max_interval_seconds: 180, stereo_pan_random: true, volume_db: -3 }],
      whisper_script: { enabled: !!n?.voice, text: n?.voice ? "Hi… take a slow breath with me. You're safe here. Let everything soften… and drift." : "" },
    },
    youtube_seo_packaging: {
      title: `${niche} for Deep Sleep & Relaxation (${hrs})`,
      thumbnail_prompt: `${prompt}, high contrast warm vs cool lighting, single clear focal point, 16:9`,
      description: `Relax with ${hrs.toLowerCase()} of ${niche.toLowerCase()}...\n\nChapters below.\n\nDisclaimer: for relaxation only, not medical advice.`,
      tags: [niche, "asmr", "sleep sounds", "relaxing sounds", "asmr for sleep", `${niche} ${hrs.toLowerCase()}`],
      shorts_hook_caption: "Fall asleep in minutes",
    },
  };
}
