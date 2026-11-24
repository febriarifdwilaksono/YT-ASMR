/**
 * kie.ai model catalog (shared by server + UI).
 *
 * PRICES: researched 2026-11-20 from kie.ai model/pricing pages via web search (kie.ai itself was not reachable
 * from the build environment). kie.ai changes prices often, so:
 *   - `priceSource: "kie"`      → stated on a kie.ai page at research time
 *   - `priceSource: "estimate"` → conflicting or third-party figure, treat as a rough guide
 *   - `priceCredits: null`      → no price found; set it in Settings → AI Models before relying on cost estimates
 * Owners can override any price per workspace (Settings → AI Models). 1 USD = 200 kie credits.
 *
 * MODEL IDS: `idVerified: true` means the exact id was seen on a docs.kie.ai page. Unverified ids must be checked
 * against https://docs.kie.ai before production use.
 */
export const CREDITS_PER_USD = 200;
export type Modality = "image" | "video" | "sound" | "music";
export type Tier = "budget" | "balanced" | "premium";
export interface KieModel {
  key: string;            // stable key used in settings
  id: string;             // kie.ai "model" string
  name: string; modality: Modality; tier: Tier;
  priceCredits: number | null; unit: "image" | "clip" | "second" | "request" | "song";
  clipSeconds?: number;   // for per-clip video prices
  priceSource: "kie" | "estimate" | "official";
  /** Who serves the model: kie.ai (default) or Meta Model API. */
  provider?: "kie" | "meta";
  idVerified: boolean;
  recommended?: boolean;  // AuraFlow's pick for this tier (quality for long-form ASMR, not just price)
  why: string;
  input: (o: { prompt: string; imageUrl?: string; aspect?: string; seconds?: number }) => Record<string, unknown>;
}

const ar = (a?: string) => a || "16:9";

export const KIE_MODELS: KieModel[] = [
  /* ---------------- images (keyframes + thumbnails) ---------------- */
  { key: "z-image", id: "z-image", name: "Z-Image (Tongyi)", modality: "image", tier: "budget", priceCredits: 0.8, unit: "image", priceSource: "kie", idVerified: true, recommended: true,
    why: "Cheapest image model on kie (~$0.004). Good enough for preview runs and drafts; supports 16:9.",
    input: (o) => ({ prompt: o.prompt.slice(0, 1000), aspect_ratio: ar(o.aspect) }) },
  { key: "muse-image", id: "muse-image-1.0", name: "Meta Muse Image", modality: "image", tier: "budget", priceCredits: 2, unit: "image", priceSource: "official", idVerified: true, provider: "meta",
    why: "$0.01 per image (Meta's price), strong photoreal quality for the price. Needs a Meta key; output size isn't configurable (16:9 is requested in the prompt, the renderer crops). For image-to-video it needs S3/R2 storage unless Meta returns a URL.",
    input: (o) => ({ prompt: o.prompt, aspect: o.aspect }) },
  { key: "seedream-5-5", id: "seedream/5-5-text-to-image", name: "Seedream 5.5 (2K)", modality: "image", tier: "balanced", priceCredits: 6.3, unit: "image", priceSource: "kie", idVerified: true, recommended: true,
    why: "Strong photoreal scenes at 2K for ~$0.03. Best value for cinematic 16:9 ASMR keyframes.",
    input: (o) => ({ prompt: o.prompt, aspect_ratio: ar(o.aspect), resolution: "2K" }) },
  { key: "qwen3", id: "qwen3/text-to-image", name: "Qwen Image 3", modality: "image", tier: "balanced", priceCredits: 4.8, unit: "image", priceSource: "kie", idVerified: true,
    why: "~$0.024 per 1K/2K image, wide aspect-ratio support (incl. 21:9).",
    input: (o) => ({ prompt: o.prompt, aspect_ratio: ar(o.aspect) }) },
  { key: "gpt-image-2", id: "gpt-image-2-text-to-image", name: "GPT Image 2 (2K)", modality: "image", tier: "premium", priceCredits: 10, unit: "image", priceSource: "kie", idVerified: true,
    why: "~$0.05 at 2K ($0.08 at 4K). Excellent prompt following, good for thumbnails with precise composition.",
    input: (o) => ({ prompt: o.prompt, aspect_ratio: ar(o.aspect), resolution: "2K" }) },
  { key: "nano-banana-pro", id: "nano-banana-pro", name: "Nano Banana Pro (4K)", modality: "image", tier: "premium", priceCredits: 24, unit: "image", priceSource: "kie", idVerified: false, recommended: true,
    why: "~$0.12 at 4K ($0.09 at 1K/2K). Top-tier realism and texture for 4K uploads and click-worthy thumbnails.",
    input: (o) => ({ prompt: o.prompt, aspect_ratio: ar(o.aspect), resolution: "4K" }) },

  /* ---------------- image → video (seamless scene loops) ---------------- */
  // Every model here takes a first AND last frame; both are the keyframe, so each clip ends where it starts.
  // Hailuo 02 accepts a last frame only at 768P: at 512P kie fails the task ("Internal Error", tested 2026-11-24).
  { key: "hailuo-02-768", id: "hailuo/02-image-to-video-standard", name: "Hailuo 02 Standard 768P (first-last frame)", modality: "video", tier: "budget", priceCredits: 30, unit: "clip", clipSeconds: 6, priceSource: "kie", idVerified: true, recommended: true,
    why: "30 credits (~$0.15) per 6s 768P clip. Returned to the first frame almost exactly in our test: the cleanest loop.",
    input: (o) => ({ prompt: o.prompt.slice(0, 1500), image_url: o.imageUrl, end_image_url: o.imageUrl, duration: "6", resolution: "768P" }) },
  { key: "seedance-2-mini", id: "bytedance/seedance-2-mini", name: "Seedance 2.0 Mini 480p (first-last frame, cheapest)", modality: "video", tier: "budget", priceCredits: 19, unit: "clip", clipSeconds: 5, priceSource: "kie", idVerified: true,
    why: "19 credits (~$0.095) per 5s 480p clip, more motion. Follows the last frame only loosely in our test, so the loop relies on the crossfade.",
    input: (o) => ({ prompt: o.prompt.slice(0, 2500), first_frame_url: o.imageUrl, last_frame_url: o.imageUrl, resolution: "480p", aspect_ratio: "16:9", duration: 5, generate_audio: false }) },
  { key: "kling-2-5-turbo", id: "kling/v2-5-turbo-image-to-video-pro", name: "Kling 2.5 Turbo (first-last frame)", modality: "video", tier: "balanced", priceCredits: 63, unit: "clip", clipSeconds: 5, priceSource: "kie", idVerified: true, recommended: true,
    why: "~$0.315 per clip. Fast and stable camera, a solid all-rounder.",
    input: (o) => ({ prompt: o.prompt.slice(0, 2500), image_url: o.imageUrl, tail_image_url: o.imageUrl, duration: "5" }) },
  { key: "kling-3-0", id: "kling-3.0/video", name: "Kling 3.0 Pro (first-last frame)", modality: "video", tier: "premium", priceCredits: 136, unit: "clip", clipSeconds: 5, priceSource: "estimate", idVerified: true, recommended: true,
    why: "~$0.68 per 5s clip (third-party figure). Best detail/physics for macro & tactile niches.",
    input: (o) => ({ prompt: o.prompt, image_urls: [o.imageUrl, o.imageUrl], duration: "5", mode: "pro", sound: false, multi_shots: false }) },
  { key: "seedance-2-5-1080", id: "bytedance/seedance-2-5", name: "Seedance 2.5 1080p (first-last frame)", modality: "video", tier: "premium", priceCredits: 158, unit: "second", priceSource: "kie", idVerified: true,
    why: "~$0.79 per second at 1080p (480p: ~$0.14/s). Highest fidelity, but expensive per clip.",
    input: (o) => ({ prompt: o.prompt, first_frame_url: o.imageUrl, last_frame_url: o.imageUrl, resolution: "1080p", aspect_ratio: "16:9", duration: o.seconds ?? 5, generate_audio: false }) },

  /* ---------------- sound (ambient beds + triggers) ---------------- */
  { key: "suno-sounds", id: "ai-music-api/sounds", name: "Suno Sounds (loop)", modality: "sound", tier: "balanced", priceCredits: 2.5, unit: "request", priceSource: "kie", idVerified: true, recommended: true,
    why: "Ambient/foley sound loops on kie (rain, fire, wind). 2.5 credits (~/usr/bin/bash.0125) per sound, measured from the credit balance on a real job (9 sounds = 22.5 credits); kie does not publish it.",
    // beds (long) loop seamlessly; triggers (short one-shots) must not loop
    input: (o) => ({ prompt: o.prompt.slice(0, 500), model: "V6", sound_loop: (o.seconds ?? 22) >= 10 }) },
  { key: "eleven-sfx-v2", id: "elevenlabs/sound-effect-v2", name: "ElevenLabs Sound Effects v2 (removed from kie)", modality: "sound", tier: "balanced", priceCredits: null, unit: "request", priceSource: "estimate", idVerified: false,
    why: "No longer offered by kie.ai (createTask answers 'model name not supported'). Kept so old settings still load; pick Suno Sounds instead.",
    input: (o) => ({ text: o.prompt, duration_seconds: Math.min(22, o.seconds ?? 22), loop: true, prompt_influence: 0.45 }) },

  /* ---------------- music (lullabies, piano, sound-bath niches) ---------------- */
  { key: "suno-v6", id: "V6", name: "Suno V6 (instrumental)", modality: "music", tier: "premium", priceCredits: 12, unit: "song", priceSource: "kie", idVerified: true, recommended: true,
    why: "Full instrumental tracks for music-based niches (lullaby, piano, kalimba). 12 credits (~$0.06) per generation on kie. Suno V5 was discontinued by kie.ai, V6 replaces it.",
    input: (o) => ({ prompt: o.prompt.slice(0, 480), customMode: false, instrumental: true, model: "V6" }) },
  { key: "suno-v5", id: "V5", name: "Suno V5 (discontinued: uses V6)", modality: "music", tier: "premium", priceCredits: 12, unit: "song", priceSource: "kie", idVerified: false,
    why: "Discontinued by kie.ai. Kept so old settings still load; jobs use Suno V6 instead.",
    input: (o) => ({ prompt: o.prompt.slice(0, 480), customMode: false, instrumental: true, model: "V6" }) },
];

export const TIERS: Tier[] = ["budget", "balanced", "premium"];
/** Models kie.ai withdrew or that stopped working there, mapped to their replacement so saved settings keep working. */
export const RETIRED_MODELS: Record<string, string> = { "eleven-sfx-v2": "suno-sounds", "suno-v5": "suno-v6", 
  // these cannot make first-last-frame clips
  "seedance-lite-720": "hailuo-02-768", "hailuo-02-512": "hailuo-02-768", "hailuo-2-3-std": "hailuo-02-768", "hailuo-2-3": "hailuo-02-768", "wan-2-6": "hailuo-02-768" };
export const modelByKey = (k?: string) => KIE_MODELS.find((m) => m.key === k) ?? (k && RETIRED_MODELS[k] ? KIE_MODELS.find((m) => m.key === RETIRED_MODELS[k]) : undefined);

/** USD for one use (one image, one clip of `seconds`, one request/song). null if price unknown. */
export function unitCostUsd(m: KieModel, override?: number | null, seconds = 5) {
  const credits = override ?? m.priceCredits;
  if (credits == null) return null;
  return (m.unit === "second" ? credits * seconds : credits) / CREDITS_PER_USD;
}

/** Cheapest and recommended model per tier for one modality (uses workspace price overrides). */
export function tierPicks(modality: Modality, overrides: Record<string, number> = {}) {
  return TIERS.map((tier) => {
    const ms = KIE_MODELS.filter((m) => m.modality === modality && m.tier === tier);
    const priced = ms.filter((m) => unitCostUsd(m, overrides[m.key]) != null).sort((a, b) => unitCostUsd(a, overrides[a.key])! - unitCostUsd(b, overrides[b.key])!);
    return { tier, models: ms, cheapest: priced[0]?.key, recommended: ms.find((m) => m.recommended)?.key ?? priced[0]?.key };
  }).filter((t) => t.models.length);
}

/** thumb = image model for the YouTube thumbnail (any image model; quality matters more than price here). */
export interface KieSelection { image?: string; video?: string; sound?: string; music?: string; thumb?: string }
export const DEFAULT_SELECTION: Required<KieSelection> = { image: "seedream-5-5", video: "hailuo-02-768", sound: "suno-sounds", music: "suno-v6", thumb: "seedream-5-5" };

/** AI clips bought per scene: Klip A and Klip B (alternating takes, so the loop is harder to notice). */
export const CLIPS_PER_SCENE = 2;

/** Rough cost of one finished video: keyframes + clips + thumbnail + sound layers. */
/** budget = cheapest image (Z-Image) + free local camera motion, so no video clips are bought. */
/** own = scenes filled by your uploads (videosInAi = uploaded videos among the scenes that would get an AI clip). */
/** videoScenes = how many scenes get a paid AI video clip (default: all; Hybrid = 1; Budget = 0). */
export function estimateVideoCost(sel: KieSelection, scenes: number, soundLayers: number, overrides: Record<string, number> = {}, budget = false, noVisuals = false, videoScenes = scenes, own: { images: number; videos: number; videosInAi: number } = { images: 0, videos: 0, videosInAi: 0 }) {
  const pick = (mod: Modality) => modelByKey(budget && mod === "image" ? "z-image" : sel[mod] ?? DEFAULT_SELECTION[mod])!;
  const img = pick("image"), vid = pick("video"), snd = pick("sound");
  const parts = {
    keyframes: noVisuals ? 0 : unitCostUsd(img, overrides[img.key]) == null ? null : unitCostUsd(img, overrides[img.key])! * Math.max(0, scenes - own.images - own.videos), // your uploads need no AI image; thumbnail is a frame from the video, not a new image
    clips: budget || noVisuals ? 0 : unitCostUsd(vid, overrides[vid.key], vid.clipSeconds ?? 5) == null ? null : unitCostUsd(vid, overrides[vid.key], vid.clipSeconds ?? 5)! * Math.max(0, Math.min(scenes, videoScenes) - own.videosInAi) * CLIPS_PER_SCENE,
    sound: unitCostUsd(snd, overrides[snd.key]) == null ? null : unitCostUsd(snd, overrides[snd.key])! * soundLayers,
  };
  const known = Object.values(parts).filter((x): x is number => x != null);
  return { parts, total: known.reduce((a, b) => a + b, 0), complete: known.length === 3 };
}
