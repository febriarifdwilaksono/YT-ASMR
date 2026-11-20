"use client";
import { useEffect, useState } from "react";
import { Check, Image as ImageIcon, Film, AudioLines, Music, Info } from "lucide-react";
import { Card, CardHead, Badge } from "./ui";
import { api, post } from "@/lib/api";
import { KIE_MODELS, CREDITS_PER_USD, DEFAULT_SELECTION, tierPicks, unitCostUsd, estimateVideoCost, type KieSelection, type Modality } from "@/lib/kie-catalog";

type S = { kieKey?: string; kieModels?: KieSelection; kiePrices?: Record<string, number> };
const MOD: { m: Modality; label: string; icon: typeof ImageIcon; unitNote: string }[] = [
  { m: "image", label: "Image (keyframes & thumbnail)", icon: ImageIcon, unitNote: "per image" },
  { m: "video", label: "Image → video (scene loops)", icon: Film, unitNote: "per clip" },
  { m: "sound", label: "Sound (ambient beds & triggers)", icon: AudioLines, unitNote: "per request" },
  { m: "music", label: "Music (music-based niches)", icon: Music, unitNote: "per song" },
];
const TIER_LABEL = { budget: "Budget", balanced: "Balanced", premium: "Premium" };
const usd = (n: number | null) => (n == null ? "price unknown" : n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(3)}`);

export default function AiModels({ canEdit }: { canEdit: boolean }) {
  const [s, setS] = useState<S | null>(null);
  useEffect(() => { api<S>("/api/settings").then(setS).catch(() => setS({})); }, []);
  if (!s) return null;
  const sel = { ...DEFAULT_SELECTION, ...(s.kieModels || {}) };
  const prices = s.kiePrices || {};
  const choose = async (m: Modality, key: string) => { setS({ ...s, kieModels: { ...sel, [m]: key } }); setS(await post<S>("/api/settings", { kieModels: { [m]: key } }, "PUT")); };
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

      {MOD.map(({ m, label, icon: Icon, unitNote }) => (
        <Card key={m}>
          <CardHead title={label} sub={`Selected: ${KIE_MODELS.find((x) => x.key === sel[m])?.name}`} right={<Icon className="h-4 w-4 text-white/40" />} />
          <div className="grid gap-3 p-5 lg:grid-cols-3">
            {tierPicks(m, prices).map((t) => (
              <div key={t.tier} className="rounded-xl border border-white/10 bg-white/[.02] p-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-white/40">{TIER_LABEL[t.tier]}</p>
                <div className="space-y-2">
                  {t.models.map((x) => {
                    const cost = unitCostUsd(x, prices[x.key], x.clipSeconds ?? 5);
                    const active = sel[m] === x.key;
                    return (
                      <div key={x.key} className={`rounded-lg border p-3 transition ${active ? "border-indigo-500/60 bg-indigo-500/10" : "border-white/5 bg-white/[.02]"}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white">{x.name}</p>
                            <p className="font-mono text-xs text-emerald-400">{usd(cost)} <span className="text-white/35">{x.unit === "second" ? "per 5s clip" : unitNote}</span></p>
                          </div>
                          {canEdit && <button onClick={() => choose(m, x.key)} className={`shrink-0 rounded-md px-2 py-1 text-[11px] ${active ? "bg-indigo-500 text-white" : "border border-white/10 text-white/60 hover:bg-white/5"}`}>{active ? <Check className="h-3.5 w-3.5" /> : "Use"}</button>}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {t.cheapest === x.key && <Badge tone="green">Cheapest</Badge>}
                          {t.recommended === x.key && <Badge tone="indigo">Recommended</Badge>}
                          {prices[x.key] != null ? <Badge tone="sky">your price</Badge> : <Badge tone={x.priceSource === "kie" ? "gray" : "amber"}>{x.priceSource === "kie" ? "kie.ai listed" : "estimate"}</Badge>}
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
