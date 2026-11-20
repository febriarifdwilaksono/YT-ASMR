import type { Settings } from "./db";
import { claudeText, type ClaudeModel, type Effort } from "./claude";
import { metaChat, META_TEXT_MODEL } from "./meta";

/** Per-task Claude model + effort (Settings → AI Models). Defaults follow the cost/quality recommendation. */
export type LlmTask = "director" | "brief" | "titles";
export const CLAUDE_TASK_DEFAULTS: Record<LlmTask, { model: ClaudeModel; effort: Effort }> = {
  director: { model: "claude-sonnet-5-5", effort: "medium" },
  brief: { model: "claude-haiku-5-5", effort: "low" },
  titles: { model: "claude-haiku-5-5", effort: "low" },
};
export const claudeTask = (s: Settings, t: LlmTask) => ({ ...CLAUDE_TASK_DEFAULTS[t], ...(s.claudeTasks?.[t] ?? {}) });
export const llmConfigured = (s: Settings) => !!(s.anthropicKey || s.metaKey || s.geminiKey || s.openaiKey);
/** Claude and Meta in the order the workspace prefers (Settings → AI Models → primary text provider). */
export const primaryOrder = (s: Settings) => (s.textPrimary === "meta" ? ["meta", "claude"] : ["claude", "meta"]) as ("claude" | "meta")[];

/** Short free-text generation: Claude → Gemini → OpenAI, first configured provider that succeeds. */
export async function llmText(s: Settings, task: LlmTask, prompt: string): Promise<{ text: string; provider: string; cost: number } | null> {
  for (const p of primaryOrder(s)) {
    try {
      if (p === "claude" && s.anthropicKey) { const { model, effort } = claudeTask(s, task); const r = await claudeText(s.anthropicKey, model, effort, prompt); if (r.text) return { text: r.text, provider: model, cost: r.cost }; }
      if (p === "meta" && s.metaKey) { const r = await metaChat(s.metaKey, [{ role: "user", content: prompt }], 2000); if (r.text) return { text: r.text, provider: META_TEXT_MODEL, cost: r.cost }; }
    } catch (e) { console.warn(`[llm] ${p} failed for ${task}, trying fallback:`, (e as Error).message); }
  }
  try {
    if (s.geminiKey) {
      const model = s.llmModel.startsWith("gemini") ? s.llmModel : "gemini-2.5-flash";
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${s.geminiKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }) });
      const text = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (text) return { text: text.trim(), provider: model, cost: 0 };
    }
    if (s.openaiKey) {
      const model = s.llmModel.startsWith("gemini") || s.llmModel.startsWith("claude") ? "gpt-4.1-mini" : s.llmModel;
      const r = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.openaiKey}` }, body: JSON.stringify({ model, messages: [{ role: "user", content: prompt }] }) });
      const text = (await r.json()).choices?.[0]?.message?.content ?? "";
      if (text) return { text: text.trim(), provider: model, cost: 0 };
    }
  } catch (e) { console.warn(`[llm] fallback provider failed for ${task}:`, (e as Error).message); }
  return null;
}
