"use client";
import { useEffect, useState } from "react";
import { Check, Image as ImageIcon, Film, AudioLines, Music, Info } from "lucide-react";
import { Card, CardHead, Badge } from "./ui";
import { api, post } from "@/lib/api";
import { KIE_MODELS, modelByKey, CREDITS_PER_USD, DEFAULT_SELECTION, tierPicks, unitCostUsd, estimateVideoCost, type KieSelection, type Modality } from "@/lib/kie-catalog";

type S = { kieKey?: string; anthropicKey?: string; metaKey?: string; textPrimary?: "claude" | "meta"; kieModels?: KieSelection; kiePrices?: Record<string, number>; claudeTasks?: Record<string, { model: string; effort: string }> };
const CLAUDE = [
  { id: "claude-haiku-5-5", name: "Haiku 5.5", inPerM: 0.1, outPerM: 0.5 },
  { id: "claude-sonnet-5-5", name: "Sonnet 5.5", inPerM: 2, outPerM: 10 },
  { id: "claude-opus-5-5", name: "Opus 5.5", inPerM: 4, outPerM: 20 },
];
const TASKS = [
  { key: "director", label: "AI Director (plan + SEO, 1 call per video)", def: { model: "claude-sonnet-5-5", effort: "medium" }, tokIn: 6000, tokOut: 5000 }, // measured: ≈ $0.04 per video on Sonnet 5.5 (low)
  { key: "brief", label: "Weekly AI brief", def: { model: "claude-haiku-5-5", effort: "low" }, tokIn: 1500, tokOut: 600 },
  { key: "titles", label: "Title variants", def: { model: "claude-haiku-5-5", effort: "low" }, tokIn: 300, tokOut: 400 },
];
const OPTIONS = [
  { model: "claude-haiku-5-5", label: "Budget", note: "about 20× cheaper; good plans, a little less detail" },
  { model: "claude-sonnet-5-5", label: "Quality", note: "richest sound palettes, titles and descriptions" },
];
// rough multiplier on output tokens: higher effort = more thinking tokens
const EFFORT_X: Record<string, number> = { low: 0.6, medium: 1, high: 1.8 };
// sel = which selection slot the card sets; m = which models it lists (the thumbnail slot lists image models)
const MOD: { sel: keyof KieSelection; m: Modality; label: string; icon: typeof ImageIcon; unitNote: string }[] = [
  { sel: "image", m: "image", label: "Image (scene keyframes)", icon: ImageIcon, unitNote: "per image" },
  { sel: "video", m: "video", label: "Image → video (scene loops)", icon: Film, unitNote: "per clip" },
  { sel: "sound", m: "sound", label: "Sound (ambient beds & triggers)", icon: AudioLines, unitNote: "per request" },
  { sel: "music", m: "music", label: "Music (music-based niches)", icon: Music, unitNote: "per song" },
];
const TIER_LABEL = { budget: "Budget", balanced: "Balanced", premium: "Premium" };
const usd = (n: number | null) => (n == null ? "price unknown" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

export default function AiModels({ canEdit }: { canEdit: boolean }) {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => { api<S>("/api/settings").then(setS).catch(() => setS({})); }, []);
  if (!s) return null;
  const sel = { ...DEFAULT_SELECTION, ...(s.kieModels || {}) };
  sel.video = modelByKey(sel.video)?.key ?? DEFAULT_SELECTION.video; // a removed model shows as its replacement
  const prices = s.kiePrices || {};
  const choose = async (slot: keyof KieSelection, key: string) => { setS({ ...s, kieModels: { ...sel, [slot]: key } }); setS(await post<S>("/api/settings", { kieModels: { [slot]: key } }, "PUT")); };
  const setPrice = async (key: string, v: string) => setS(await post<S>("/api/settings", { kiePrices: { [key]: v === "" ? null : Number(v) } }, "PUT"));
  const est = estimateVideoCost(sel, 4, 4, prices);
  const est6 = estimateVideoCost(sel, 6, 5, prices);

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-white">kie.ai: one key for images, video and audio</p>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-white/50">When a kie.ai key is saved (API Keys tab), every render uses the models selected below. Prices were researched on 2026-11-20 and kie.ai changes them often, so badges show where each number came from; override any price with what your kie.ai dashboard shows. 1 USD = {CREDITS_PER_USD} credits. Failed tasks are not charged by kie.ai.</p>
          </div>
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-right">
            <p className="text-[11px] uppercase tracking-wider text-indigo-200/70">Est. AI cost per video</p>
            <p className="font-mono text-2xl font-semibold text-white">${est.total.toFixed(2)}{!est.complete && "+"}</p>
            <p className="text-[11px] text-white/45">4 scenes · 6 scenes: ${est6.total.toFixed(2)}{!est6.complete && "+"}</p>
          </div>
        </div>
        {!s.kieKey && <p className="mt-3 flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300"><Info className="h-4 w-4" />No kie.ai key saved yet. Renders use fal.ai/ElevenLabs keys if set, otherwise offline preview clips.</p>}
        {!est.complete && <p className="mt-2 text-xs text-white/40">“+”: some selected models have no known price yet. Enter it below to complete the estimate.</p>}
      </Card>

      <Card>
        <CardHead title="Text AI" sub="AI Director, weekly brief and title variants. The primary provider is tried first; the other one, then Gemini/OpenAI, are fallbacks."
          right={<div className="flex items-center gap-2"><span className="text-[11px] text-white/45">Primary</span>
            <select disabled={!canEdit} value={s.textPrimary || "claude"} onChange={async (e) => setS(await post<S>("/api/settings", { textPrimary: e.target.value }, "PUT"))} className="rounded-lg border border-white/10 bg-card px-2 py-1 text-xs outline-none">
              <option value="claude">Claude (Anthropic){s.anthropicKey ? "" : " · no key"}</option><option value="meta">Meta Muse Spark{s.metaKey ? "" : " · no key"}</option>
            </select></div>} />
        {(s.textPrimary || "claude") === "meta" && (
          <div className="mx-5 mt-4 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-xs text-white/65">
            Meta Muse Spark 1.3 runs every text task (no per-task model/effort choice). Est. per call: Director ≈ ${((3000 * 1.25 + 5000 * 4.25) / 1e6).toFixed(3)}, brief ≈ ${((1500 * 1.25 + 600 * 4.25) / 1e6).toFixed(4)}, titles ≈ ${((300 * 1.25 + 400 * 4.25) / 1e6).toFixed(4)}. Price $1.25 / $4.25 per 1M tokens (third-party sources). The Claude settings below apply when Claude is used as fallback.
          </div>
        )}
        <div className="grid gap-3 p-5 lg:grid-cols-3">
          {TASKS.map((t) => {
            const cur = { ...t.def, ...(s.claudeTasks?.[t.key] || {}) };
            const m = CLAUDE.find((x) => x.id === cur.model)!;
            const est = (t.tokIn * m.inPerM + t.tokOut * EFFORT_X[cur.effort] * m.outPerM) / 1e6;
            const save = async (patch: Partial<typeof cur>) => setS(await post<S>("/api/settings", { claudeTasks: { [t.key]: { ...cur, ...patch } } }, "PUT"));
            return (
              <div key={t.key} className="rounded-xl border border-white/10 bg-white/[.02] p-4">
                <p className="text-sm font-medium text-white">{t.label}</p>
                {/* two choices only: cheapest or best quality (effort stays low: enough for this task, fewer thinking tokens) */}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {OPTIONS.map((o) => {
                    const om = CLAUDE.find((x) => x.id === o.model)!;
                    const price = (t.tokIn * om.inPerM + t.tokOut * EFFORT_X.low * om.outPerM) / 1e6;
                    const on = cur.model === o.model;
                    return (
                      <button key={o.model} disabled={!canEdit} onClick={() => save({ model: o.model, effort: "low" })}
                        className={`rounded-lg border px-3 py-2 text-left disabled:opacity-50 ${on ? "border-indigo-400/60 bg-indigo-500/15" : "border-white/10 hover:bg-white/5"}`}>
                        <p className="text-xs font-medium text-white">{o.label}</p>
                        <p className="text-[11px] text-white/50">{om.name}</p>
                        <p className="mt-1 font-mono text-xs text-emerald-400">≈ ${price < 0.01 ? price.toFixed(4) : price.toFixed(3)}<span className="text-white/35"> {t.key === "director" ? "per video" : "per call"}</span></p>
                        <p className="mt-1 text-[10px] leading-snug text-white/40">{o.note}</p>
                      </button>
                    );
                  })}
                </div>
                {!OPTIONS.some((o) => o.model === cur.model) && <p className="mt-2 text-[11px] text-amber-300">Now: {m.name} ({cur.effort}), ≈ ${est.toFixed(3)} per call. Pick one of the two above.</p>}
              </div>
            );
          })}
        </div>
        <p className="px-5 pb-5 text-[11px] text-white/35">Prices: Haiku 5.5 $0.10 / $0.50, Sonnet 5.5 $2 / $10 per million input / output tokens. Estimates use low effort; actual costs are recorded per video in the job.</p>
      </Card>

      {MOD.map(({ sel: slot, m, label, icon: Icon, unitNote }) => (
        <Card key={slot}>
          <CardHead title={label} sub={`Selected: ${KIE_MODELS.find((x) => x.key === sel[slot])?.name}`} right={<Icon className="h-4 w-4 text-white/40" />} />
          <div className="grid gap-3 p-5 lg:grid-cols-3">
            {tierPicks(m, prices).map((t) => (
              <div key={t.tier} className="rounded-xl border border-white/10 bg-white/[.02] p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">{TIER_LABEL[t.tier]}</p>
                <div className="space-y-2">
                  {t.models.map((x) => {
                    const cost = unitCostUsd(x, prices[x.key], x.clipSeconds ?? 5);
                    const active = sel[slot] === x.key;
                    return (
                      <div key={x.key} className={`rounded-lg border p-3 transition ${active ? "border-indigo-500/60 bg-indigo-500/10" : "border-white/5 bg-white/[.02]"}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white">{x.name}</p>
                            <p className="font-mono text-xs text-emerald-400">{usd(cost)} <span className="text-white/35">{x.unit === "second" ? "per 5s clip" : unitNote}</span></p>
                          </div>
                          {canEdit && <button onClick={() => choose(slot, x.key)} className={`shrink-0 rounded-md px-2 py-1 text-[11px] ${active ? "bg-indigo-500 text-white" : "border border-white/10 text-white/60 hover:bg-white/5"}`}>{active ? <Check className="h-3.5 w-3.5" /> : "Use"}</button>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {t.cheapest === x.key && <Badge tone="green">Cheapest</Badge>}
                          {t.recommended === x.key && <Badge tone="indigo">Recommended</Badge>}
                          {prices[x.key] != null ? <Badge tone="sky">your price</Badge> : <Badge tone={x.priceSource === "estimate" ? "amber" : x.priceSource === "official" ? "green" : "gray"}>{x.priceSource === "kie" ? "kie.ai listed" : x.priceSource === "official" ? "official price" : "estimate"}</Badge>}
                          {x.provider === "meta" && <Badge tone="sky">via Meta{s.metaKey ? "" : " · no key"}</Badge>}
                          {!x.idVerified && <Badge tone="amber">model id unverified</Badge>}
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-white/45">{x.why}</p>
                        {canEdit && (
                          <label className="mt-2 flex items-center gap-2 text-[11px] text-white/40">credits
                            <input key={`${x.key}:${prices[x.key] ?? ""}`} type="number" min={0} step="0.1" defaultValue={prices[x.key] ?? x.priceCredits ?? ""} placeholder="?" onBlur={(e) => { const v = e.target.value; if (v !== String(prices[x.key] ?? x.priceCredits ?? "")) setPrice(x.key, v); }}
                              className="w-20 rounded-md border border-white/10 bg-black/20 px-2 py-0.5 font-mono text-white/80 outline-none" />
                            <span>{x.unit === "second" ? "/ second" : `/ ${x.unit}`}</span>
                            {prices[x.key] != null && <button onClick={() => setPrice(x.key, "")} className="text-indigo-300 hover:underline">reset</button>}
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </Card>
      ))}
      <p className="text-xs text-white/35">Recommended = AuraFlow&apos;s pick for long-form ASMR quality at that tier (an opinion, not a benchmark). Model ids marked “unverified” must be checked against docs.kie.ai before production.</p>
    </div>
  );
}
