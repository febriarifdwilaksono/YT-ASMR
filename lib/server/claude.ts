import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

/**
 * Claude (Anthropic API) for the text side of AuraFlow: AI Director, weekly brief, title variants.
 * Uses the official SDK, structured outputs for the Director (schema-validated JSON), adaptive thinking
 * controlled by `effort`, and server-side refusal fallbacks on Sonnet/Opus.
 */
export type ClaudeModel = "claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5";
export type Effort = "low" | "medium" | "high";
export const CLAUDE_MODELS: { id: ClaudeModel; name: string; inPerM: number; outPerM: number }[] = [
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", inPerM: 0.1, outPerM: 0.5 },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", inPerM: 2, outPerM: 10 },
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", inPerM: 4, outPerM: 20 },
];

/** Blueprint schema = the user's original "Executive Producer" JSON format, enforced by the API. */
export const BlueprintSchema = z.object({
  project_metadata: z.object({
    niche_category: z.string(), target_duration_minutes: z.number(), use_native_video_audio: z.boolean(), mood_keywords: z.array(z.string()),
  }),
  visual_scenes: z.array(z.object({
    scene_number: z.number(), chapter_title: z.string(), duration_minutes: z.number(), image_prompt_flux: z.string(), video_motion_prompt: z.string(),
  })),
  audio_architecture: z.object({
    continuous_bed: z.array(z.object({ layer_name: z.string(), elevenlabs_sfx_prompt: z.string(), volume_db: z.number() })),
    random_triggers: z.array(z.object({
      trigger_name: z.string(), elevenlabs_sfx_prompt: z.string(), min_interval_seconds: z.number(), max_interval_seconds: z.number(), stereo_pan_random: z.boolean(), volume_db: z.number(),
    })),
    whisper_script: z.object({ enabled: z.boolean(), text: z.string() }),
  }),
  youtube_seo_packaging: z.object({
    title: z.string(), thumbnail_prompt: z.string(), description: z.string(), tags: z.array(z.string()), shorts_hook_caption: z.string(),
  }),
});

const clients = new Map<string, Anthropic>();
const client = (key: string) => {
  let c = clients.get(key);
  // baseURL defaults to the real API; ANTHROPIC_BASE_URL can point at a test double.
  if (!c) { c = new Anthropic({ apiKey: key, maxRetries: 2 }); clients.set(key, c); }
  return c;
};
/** Sonnet/Opus support server-side fallbacks on refusal; Haiku does not (the caller falls back instead). */
const fallbackOpts = (model: ClaudeModel) => (model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const });

export class ClaudeRefusal extends Error {}

export function costUsd(model: string, usage: { input_tokens: number; output_tokens: number }) {
  const m = CLAUDE_MODELS.find((x) => x.id === model) ?? CLAUDE_MODELS[1];
  return (usage.input_tokens * m.inPerM + usage.output_tokens * m.outPerM) / 1e6;
}

/** AI Director: one schema-validated production plan. Streams because output + thinking can be long. */
export async function claudeBlueprint(key: string, model: ClaudeModel, effort: Effort, system: string, user: string) {
  const stream = client(key).beta.messages.stream({
    model, max_tokens: 32000,
    ...fallbackOpts(model),
    thinking: { type: "adaptive" },
    output_config: { effort, format: betaZodOutputFormat(BlueprintSchema) },
    system, messages: [{ role: "user", content: user }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new ClaudeRefusal(`Claude declined the request${msg.stop_details?.category ? ` (${msg.stop_details.category})` : ""}`);
  if (msg.stop_reason === "max_tokens") throw new Error("Claude ran out of output tokens before finishing the plan");
  const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const parsed = BlueprintSchema.parse(JSON.parse(text)); // second guard on top of the API's schema enforcement
  return { blueprint: parsed, model: msg.model, cost: costUsd(msg.model, msg.usage) };
}

/** Short free-text tasks (weekly brief, title variants). */
export async function claudeText(key: string, model: ClaudeModel, effort: Effort, prompt: string, maxTokens = 2000) {
  const msg = await client(key).beta.messages.create({
    model, max_tokens: maxTokens,
    ...fallbackOpts(model),
    thinking: { type: "adaptive" },
    output_config: { effort },
    messages: [{ role: "user", content: prompt }],
  });
  if (msg.stop_reason === "refusal") throw new ClaudeRefusal("Claude declined the request");
  return { text: msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim(), cost: costUsd(msg.model, msg.usage) };
}

/** Cheap key check: lists models (no tokens spent). */
export async function claudeCheck(key: string) {
  const page = await client(key).models.list({ limit: 1 });
  return { ok: true, model: page.data[0]?.id };
}
