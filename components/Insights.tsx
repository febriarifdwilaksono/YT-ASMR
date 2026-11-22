"use client";
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, AlertOctagon, Rocket, Info, X, Sparkles, Loader2, RotateCcw, ArrowRight } from "lucide-react";
import { Card, CardHead, Seg } from "./ui";
import { api, post } from "@/lib/api";

export type Insight = {
  id: string; channelId: string; channel: string; severity: "critical" | "warning" | "opportunity" | "info"; score: number;
  title: string; detail: string; evidence: string[];
  action?: { label: string; kind: "studio" | "settings" | "connect" | "queue"; niche?: string; prompt?: string };
};

const SEV = {
  critical: { icon: AlertOctagon, color: "text-rose-400", ring: "border-rose-500/25 bg-rose-500/[.04]", label: "Critical" },
  warning: { icon: AlertTriangle, color: "text-amber-400", ring: "border-amber-500/20 bg-amber-500/[.03]", label: "Warning" },
  opportunity: { icon: Rocket, color: "text-emerald-400", ring: "border-emerald-500/20 bg-emerald-500/[.03]", label: "Opportunity" },
  info: { icon: Info, color: "text-sky-300", ring: "border-white/5 bg-white/[.02]", label: "Info" },
};

export function useInsights(withBrief = false) {
  const [data, setData] = useState<{ insights: Insight[]; brief: string | null; generatedAt: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try { setData(await api(`/api/insights${withBrief ? "?brief=1" : ""}`)); } catch { /* ignore */ }
    setLoading(false);
  }, [withBrief]);
  useEffect(() => { load(); }, [load]);
  return { data, loading, reload: load, dismiss: async (id: string) => { setData((d) => d && { ...d, insights: d.insights.filter((i) => i.id !== id) }); await post("/api/insights/dismiss", { id }).catch(() => {}); } };
}

export function InsightCard({ i, onAction, onDismiss, compact }: { i: Insight; onAction: (i: Insight) => void; onDismiss?: (id: string) => void; compact?: boolean }) {
  const s = SEV[i.severity];
  return (
    <div className={`group relative rounded-xl border p-3 ${s.ring}`}>
      {onDismiss && <button title="Dismiss" onClick={() => onDismiss(i.id)} className="absolute right-2 top-2 rounded p-1 text-white/25 opacity-0 transition hover:bg-white/5 hover:text-white group-hover:opacity-100"><X className="h-3.5 w-3.5" /></button>}
      <p className="flex items-start gap-2 pr-6 text-sm font-medium text-white"><s.icon className={`mt-0.5 h-4 w-4 shrink-0 ${s.color}`} />{i.title}</p>
      <p className={`mt-1 text-xs leading-relaxed text-white/55 ${compact ? "line-clamp-2" : ""}`}>{i.detail}</p>
      {!compact && i.evidence.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">{i.evidence.map((e) => <span key={e} className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/50">{e}</span>)}</div>
      )}
      {i.action && <button onClick={() => onAction(i)} className="mt-2.5 inline-flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200">{i.action.label}<ArrowRight className="h-3 w-3" /></button>}
    </div>
  );
}

/** Compact panel for the Overview page. */
export function InsightsPanel({ onAction, onViewAll }: { onAction: (i: Insight) => void; onViewAll: () => void }) {
  const { data, loading, dismiss } = useInsights();
  const list = data?.insights ?? [];
  return (
    <Card>
      <CardHead title="AI Growth Insights" sub={data ? `${list.length} insight(s) · computed ${new Date(data.generatedAt).toLocaleTimeString()}` : "Analyzing channels…"} right={<button onClick={onViewAll} className="shrink-0 text-xs text-indigo-300">View all →</button>} />
      <div className="space-y-3 p-5">
        {loading && !data && <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-white/30" /></div>}
        {data && !list.length && <p className="py-8 text-center text-sm text-white/40">Nothing needs attention right now 🎉</p>}
        {list.slice(0, 4).map((i) => <InsightCard key={i.id} i={i} onAction={onAction} onDismiss={dismiss} compact />)}
      </div>
    </Card>
  );
}

/** Full list with filters + optional LLM weekly brief, for Growth Lab. */
export function InsightsBoard({ onAction }: { onAction: (i: Insight) => void }) {
  const [brief, setBrief] = useState(false);
  const { data, loading, reload, dismiss } = useInsights(brief);
  const [f, setF] = useState<"All" | "Critical" | "Warning" | "Opportunity" | "Info">("All");
  const list = (data?.insights ?? []).filter((i) => f === "All" || i.severity === f.toLowerCase());
  const counts = (s: string) => (data?.insights ?? []).filter((i) => i.severity === s).length;
  return (
    <Card>
      <CardHead title="AI Growth Insights" sub="Rules over your real YouTube Analytics + production data. Every card shows the numbers behind it."
        right={<div className="flex gap-2">
          <button onClick={async () => { await post("/api/insights/dismiss", { reset: true }); reload(); }} title="Show dismissed again" className="rounded-lg border border-white/10 p-1.5 text-white/50 hover:bg-white/5"><RotateCcw className="h-3.5 w-3.5" /></button>
          <button onClick={() => (brief ? reload() : setBrief(true))} className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 px-3 py-1.5 text-xs">{loading && brief ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}Weekly AI brief</button>
        </div>} />
      {brief && !loading && (
        <div className="mx-5 mt-4 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4 text-sm leading-relaxed text-white/80">
          {data?.brief || "Add an AI key (Claude, Gemini or OpenAI) in Settings → API Keys to get a written weekly brief. The insight cards below work without it."}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 px-5 pt-4">
        <Seg opts={["All", "Critical", "Warning", "Opportunity", "Info"]} v={f} set={setF} />
        <span className="font-mono text-[11px] text-white/40">{counts("critical")} critical · {counts("warning")} warning · {counts("opportunity")} opportunity</span>
      </div>
      <div className="grid gap-3 p-5 md:grid-cols-2">
        {list.map((i) => <InsightCard key={i.id} i={i} onAction={onAction} onDismiss={dismiss} />)}
        {data && !list.length && <p className="col-span-full py-8 text-center text-sm text-white/40">No insights in this filter.</p>}
      </div>
    </Card>
  );
}
