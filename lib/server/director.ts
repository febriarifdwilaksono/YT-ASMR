import type { Settings } from "./db";
import { cleanTitle, cleanDescription, cleanTags } from "@/lib/youtube-meta";
import { findNiche } from "@/lib/niches";
import { claudeBlueprint, BlueprintSchema } from "./claude";
import { metaChat, META_TEXT_MODEL } from "./meta";
import { claudeTask, primaryOrder, llmText } from "./llm";
import { pickAngle, angleChoices, titleClash, offConcept, fitTitle, TITLE_MIN, TITLE_MAX } from "@/lib/title-angles";
import { directorSoundBrief, signatureFirst, capSoundLayers, soundPlanBrief, soundLayerCount } from "@/lib/sound-design";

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
You are a world-class audio team in one person, plus an Executive Producer and YouTube Growth Strategist for long-form (1-2 hour) ASMR & Ambient content. Design a complete, ready-to-execute production package for ONE ASMR video based on the user's niche. Think and write as each of these roles:
- Sound Designer: chooses every sound source, its exact material and texture, and how layers combine into one believable world.
- Binaural Recording Engineer: places each sound around the listener's head (left/right, front/back, near/far) using dummy-head (KU100-style) and close-mic techniques, proximity effect and HRTF cues.
- Field Recordist: knows how each real place sounds (which materials, water, plants and objects make which sound) and describes it in plain words a sound generator understands, never in microphone jargon.
- Ambient / Soundscape Composer: builds a calm, evolving 1-2 hour arc with depth layers (far bed, near detail, sub layer) and well-spaced triggers that never startle a sleeping listener.
- Audio Post-Production Engineer: keeps everything clean: ultra-low noise floor, no hum, hiss, clicks, AI artifacts, music or voices unless the niche asks for them.
- Mixing & Mastering Engineer: sets balanced volume_db per layer, wide but phase-coherent stereo, natural dynamics, smooth non-fatiguing spectrum, final loudness for YouTube (-14 LUFS, handled by the renderer).
Output ONLY valid JSON, no preamble. It is consumed by Flux (images), Veo 3.1 / Kling (video), ElevenLabs (audio) and FFmpeg.

# RULES
- Multi-Scene Architecture: exactly {SCENES} visual scenes with different locations or camera angles but one atmosphere (avoids YouTube "repetitive content" demonetization). Scene durations must sum to target_duration_minutes.
- Visual Stability: every video_motion_prompt MUST include "static locked tripod shot, seamless micro-motion, no camera pan or zoom".
- Layered Soundscape: split audio into continuous_bed (constant background) and random_triggers (short 3-8s organic sounds). If the niche is tactile/macro/food, set use_native_video_audio: true and describe synced foley in video_motion_prompt.
- Whisper/roleplay niches: whisper_script.enabled true with a short calming script; otherwise false and empty.
- All YouTube metadata in {LANGUAGE}. Title: 55-70 characters (use the space, never more than 70): main sound keyword + specific place + ONE micro-niche audience angle from the input options that honestly fits this concept (who it is for / why they listen) + duration. Follow the given title formula. HONESTY (YouTube spam & deceptive-metadata policy): every sound, place, object and time of day in the title, thumbnail text, description and tags must really be in the concept and scenes; never name sounds or places the video does not have. Tags: only relevant ones, no unrelated trending keywords. It must open with different words than every existing title on the channel. No medical claims (no "cure", "treat", "heal"). No ALL-CAPS title, no emoji spam, no clickbait lies. Description: 2 keyword-rich paragraphs + full chapter timestamps + sleep/therapy audio disclaimer. 15-20 tags broad to long-tail. shorts_hook_caption: 2-4 punchy words naming the place + sound (e.g. "RAIN ON TIN ROOF", "STORM AT THE CABIN"); it is also the big text on the thumbnail, so make it concrete and different from the title. thumbnail_prompt: ONE striking, instantly readable photoreal image for the thumbnail (strong warm-vs-cool light contrast, one clear focal subject on the right two-thirds, calm dark space on the left third, no text).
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
  // the model sometimes returns fewer scenes than asked: add camera-angle variations of the scenes it did write
  const ANGLES = ["intimate close-up detail", "wide establishing view", "low-angle cozy corner view", "atmospheric view through a window", "overhead top-down view"];
  for (let k = 0; b.visual_scenes.length < scenes; k++) {
    const src = b.visual_scenes[k % b.visual_scenes.length];
    const angle = ANGLES[k % ANGLES.length];
    b.visual_scenes.push({ ...src, chapter_title: `${src.chapter_title.replace(/^[\d:]+\s*-\s*/, "")} · ${angle.split(" ").slice(-2).join(" ")}`, image_prompt_flux: `${src.image_prompt_flux}, ${angle}` });
  }
  const per = duration / b.visual_scenes.length;
  let t = 0;
  b.visual_scenes.forEach((s, i) => {
    s.scene_number = i + 1; s.duration_minutes = per;
    if (!s.video_motion_prompt.includes("locked tripod")) s.video_motion_prompt += `, ${LOCK}`;
    const ts = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.round(t % 60)).padStart(2, "0")}:00`;
    s.chapter_title = s.chapter_title.replace(/^[\d:]+\s*-\s*/, `${ts} - `); t += per;
  });
  b.project_metadata.target_duration_minutes = duration;
  // sound layers: every one is a paid generation, and odd numbers break the mix (0 s intervals, +20 dB)
  const aa = b.audio_architecture;
  const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  aa.continuous_bed = (aa.continuous_bed || []).slice(0, 4).map((x) => ({ ...x, volume_db: clamp(x.volume_db, -30, 0, -8) }));
  aa.random_triggers = (aa.random_triggers || []).slice(0, 6).map((x) => {
    const min = clamp(x.min_interval_seconds, 20, 1800, 60);
    return { ...x, min_interval_seconds: min, max_interval_seconds: clamp(x.max_interval_seconds, min + 10, 3600, min * 3), volume_db: clamp(x.volume_db, -30, 0, -10) };
  });
  aa.whisper_script ||= { enabled: false, text: "" };
  const seo = b.youtube_seo_packaging;
  seo.title = fitTitle(cleanTitle(seo.title));
  seo.description = cleanDescription(seo.description || "");
  seo.tags = cleanTags(Array.from(new Set(seo.tags || [])).slice(0, 25));
  return b;
}

type DirectOpts = { niche: string; prompt: string; scenes: number; duration: number; language: string; brand?: string; avoidTitles?: string[]; avoidSounds?: string[]; soundLayers?: number };

export async function direct(opts: DirectOpts, s: Settings, log: (m: string) => void, onCost?: (usd: number) => void): Promise<Blueprint> {
  // every video targets a different micro-niche (who listens / why) and title shape → different long-tail searches,
  // but the title may only promise what the concept/video really contains (YouTube spam & deceptive-metadata policy)
  const avoid = (opts.avoidTitles || []).slice(0, 15);
  const { formula } = pickAngle(avoid);
  const choices = angleChoices(avoid);
  log(`director  title angles offered: ${choices.map((c) => c.key).join(", ")} · formula "${formula}"`);
  const extra = `\n[MICRO_NICHE_ANGLE_OPTIONS]: pick the ONE that honestly fits this concept's sounds and mood (if none fits, use the closest honest audience):\n${choices.map((c) => `- ${c.audience}`).join("\n")}\n[TITLE_FORMULA]: ${formula}`;
  const sounds = (opts.avoidSounds || []).slice(0, 30);
  const soundExtra = sounds.length ? `\n[SOUND_LAYERS_IN_RECENT_VIDEOS]: this channel already used these layers; build a clearly different palette (different signature surface, different triggers), unless the concept itself names one:\n${sounds.map((t) => `- ${t}`).join("\n")}` : "";
  const layers = soundLayerCount(opts.soundLayers);
  const bp = await directRaw(opts, avoid, extra + soundExtra + soundPlanBrief(layers), s, log, onCost);
  const sw = signatureFirst(bp.audio_architecture.continuous_bed, opts.prompt, opts.niche);
  if (sw) log(`director  sound: "${sw.to}" made the loudest bed (the concept's own sound) instead of the generic "${sw.from}"`);
  const cut = capSoundLayers(bp.audio_architecture, layers);
  if (cut) log(`director  sound: ${cut} extra layer(s) dropped (${layers} sound generation(s) chosen for this video)`);
  log(`director  sound palette: ${bp.audio_architecture.continuous_bed.map((b) => `${b.layer_name} ${b.volume_db}dB`).join(" · ")} | triggers: ${bp.audio_architecture.random_triggers.map((t) => t.trigger_name).join(", ")}`);
  await distinctTitle(bp, opts, avoid, choices.map((c) => c.audience), s, log, onCost);
  return bp;
}

/** Everything the video really contains: the title may only name sounds, places and times from here. */
function videoText(bp: Blueprint, opts: DirectOpts) {
  const aa = bp.audio_architecture;
  return [opts.niche, opts.prompt, ...bp.visual_scenes.flatMap((v) => [v.chapter_title, v.image_prompt_flux]),
    ...aa.continuous_bed.flatMap((x) => [x.layer_name, x.elevenlabs_sfx_prompt]), ...aa.random_triggers.flatMap((x) => [x.trigger_name, x.elevenlabs_sfx_prompt]),
    ...(bp.project_metadata.mood_keywords || [])].join(" ");
}

/** Rewrite the title (cheap text call) when it is too short, promises something not in the video, or looks like an earlier one. */
async function distinctTitle(bp: Blueprint, opts: DirectOpts, avoid: string[], audiences: string[], s: Settings, log: (m: string) => void, onCost?: (usd: number) => void) {
  const seo = bp.youtube_seo_packaging;
  const all = opts.avoidTitles || []; // every title on the channel, not only the 15 shown to the model
  const source = videoText(bp, opts);
  const english = /^en|english/i.test(opts.language || "English");
  const problem = (t: string) => {
    const off = english ? offConcept(t, source) : [];
    return titleClash(t, all) || (off.length >= 2 ? `names "${off.join(", ")}", which is not in the concept/video` : null);
  };
  let why = problem(seo.title) || (seo.title.length < TITLE_MIN ? `only ${seo.title.length} characters` : null);
  for (let attempt = 0; why && attempt < 2; attempt++) {
    log(`director  title "${seo.title}" → rewrite (${why})`);
    const scenes = bp.visual_scenes.map((v) => v.chapter_title.replace(/^[\d:]+\s*-\s*/, "")).join("; ");
    const r = await llmText(s, "brief", `Write ONE YouTube title in ${opts.language} for a ${opts.duration}-minute ${opts.niche} sleep/relaxation video.
Concept (the video shows and sounds exactly like this): ${opts.prompt.slice(0, 500)}
Scenes: ${scenes}
Audience angle: pick the one that honestly fits the concept: ${audiences.join(" | ")}
Rules: ${TITLE_MIN}-${TITLE_MAX} characters, main sound keyword + the concept's real place + the audience benefit + duration.
Every sound, place, object and time of day in the title MUST be in the concept or scenes above (no invented thunder, fireplace, ocean, city…). No medical claims (cure/treat/heal), no ALL CAPS, no quotes, no emoji.
It must NOT share its first 3 words or most of its words with any of these existing titles:
${avoid.map((t) => `- ${t}`).join("\n") || "- (none)"}
Return only the title.`).catch(() => null);
    if (r) onCost?.(r.cost);
    const t = r?.text ? fitTitle(cleanTitle(r.text.split("\n")[0].replace(/^["'\s]+|["'\s]+$/g, ""))) : "";
    if (!t) break;
    const p = problem(t);
    if (p) { why = p; continue; }
    seo.title = t;
    why = t.length < TITLE_MIN - 10 ? `only ${t.length} characters` : null;
  }
  if (why) log(`director  ⚠ title still has a problem (${why}): the originality check keeps look-alikes as a private draft, check the title in Edit metadata`);
  else log(`director  title: "${seo.title}" (${seo.title.length} chars)`);
}

async function directRaw(opts: DirectOpts, avoid: string[], extra: string, s: Settings, log: (m: string) => void, onCost?: (usd: number) => void): Promise<Blueprint> {
  const sys = SYSTEM_PROMPT.replace("{SCENES}", String(opts.scenes)).replace("{LANGUAGE}", opts.language) + directorSoundBrief(opts.niche);
  // the channel's existing titles: a new video must not look like a copy (YouTube's inauthentic/repetitive content policy)
  const user = `[INPUT_NICHE]: ${opts.niche}\n[CONCEPT]: ${opts.prompt}\n[TARGET_DURATION_MINUTES]: ${opts.duration}\n[CHANNEL_BRAND_GUIDE]: ${opts.brand || "-"}` + extra +
    (avoid.length ? `\n[EXISTING_VIDEOS_ON_THIS_CHANNEL]: the title, thumbnail idea, shorts_hook_caption and the main place/setting must be clearly different from all of these (no reworded copies, no same location noun):\n${avoid.map((t) => `- ${t}`).join("\n")}` : "");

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
  if (raw) return validate(BlueprintSchema.parse(JSON.parse(raw.replace(/^```json|```$/g, "").trim())) as Blueprint, opts.scenes, opts.duration);

  // A configured AI key that failed must not silently turn into a generic template video: stop before anything is paid.
  if (s.anthropicKey || s.metaKey || s.geminiKey || s.openaiKey) throw new Error("AI Director: every configured AI provider failed (see the log above). Nothing was paid on kie.ai yet. Check the key / credit in Settings → API Keys, then press Resume.");
  log("director  ⚠ no LLM key → offline template blueprint");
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
