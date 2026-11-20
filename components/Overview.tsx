"use client";
import { useState } from "react";
import { RefreshCw, Sparkles, TrendingUp, TrendingDown, DollarSign, Eye, Tv, ShieldCheck, ArrowRight, AlertTriangle, Lightbulb, Rocket, CheckCircle2, Circle, Flame } from "lucide-react";
import { Card, CardHead, Badge, Bar, fmt, statusTone } from "./ui";
import type { Channel } from "@/lib/data";
import { QUEUE } from "@/lib/data";
import { InsightsPanel, type Insight } from "./Insights";

export const ypp = (c: Channel) =>
  Math.max(
    Math.min(100, (Math.min(c.subs, 1000) / 1000) * 50 + (Math.min(c.watchHours, 4000) / 4000) * 50),
    Math.min(100, (Math.min(c.subs, 1000) / 1000) * 50 + (Math.min(c.shortsViews90d, 1e7) / 1e7) * 50)
  );



const PLAYBOOK: { done: boolean; t: string }[] = [
  { done: true, t: "Unique multi-scene visuals (no single-loop videos)" },
  { done: true, t: "Originality scan before upload (reused-content policy)" },
  { done: true, t: "Prime-time schedule per audience timezone" },
  { done: true, t: "Auto Shorts funnel to long-form (3/day)" },
  { done: true, t: "Chapters, pinned comment & end screens" },
  { done: false, t: "Channel trailer & branding kit" },
  { done: false, t: "Altered/synthetic content disclosure review" },
];

export default function Overview({ channels, go, open, sync, onInsight }: { channels: Channel[]; go: (v: string) => void; open: (id: string) => void; sync: () => Promise<void>; onInsight: (i: Insight) => void }) {
  const [syncing, setSyncing] = useState(false);
  const monet = channels.filter((c) => c.status === "Monetized").length;
  const views = channels.reduce((a, c) => a + c.views28d, 0);
  const rev = channels.reduce((a, c) => a + c.revenue28d, 0);
  const hour = new Date().getHours();
  const greet = hour < 11 ? "Selamat pagi" : hour < 15 ? "Selamat siang" : hour < 19 ? "Selamat sore" : "Selamat malam";
  const near = channels.filter((c) => c.status !== "Monetized").sort((a, b) => ypp(b) - ypp(a));

  const live = channels.filter((c) => c.live);
  // week-over-week change from real daily data (live channels only)
  const wk = (from: number, to: number) => live.reduce((a, c) => a + (c.daily || []).slice(-to, from ? -from : undefined).reduce((x, d) => x + d.v, 0), 0);
  const thisWk = wk(0, 7), prevWk = wk(7, 14);
  const wow = prevWk ? ((thisWk - prevWk) / prevWk) * 100 : null;
  const monViews = channels.filter((c) => c.revenue28d > 0).reduce((a, c) => a + c.views28d, 0);
  const rpm = monViews ? (rev / monViews) * 1000 : 0;
  const last = Math.max(0, ...live.map((c) => c.lastSync || 0));
  const top = near[0];
  const toGo = top ? Math.max(0, 1000 - top.subs) : 0;
  const risky = channels.filter((c) => c.risk > 30).length;
  const stats = [
    { l: "Channel Projects", v: String(channels.length), d: `${live.length} synced from YouTube`, i: Tv },
    { l: "Monetized", v: `${monet}/${channels.length}`, d: `${near.filter((c) => ypp(c) > 60).length} close to YPP`, i: ShieldCheck },
    { l: "Views · 28 days", v: fmt(views), d: wow === null ? "connect YouTube for trends" : `${wow >= 0 ? "+" : ""}${wow.toFixed(1)}% week over week`, i: Eye },
    { l: "Est. Revenue · 28d", v: `$${fmt(rev)}`, d: rpm ? `avg RPM $${rpm.toFixed(2)}` : "no revenue data yet", i: DollarSign },
  ];

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-600/20 via-card to-violet-700/10 p-6 md:p-8">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-violet-600/25 blur-3xl" />
        <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="indigo"><Sparkles className="h-3 w-3" /> Agent online</Badge>
              <Badge tone={live.length ? "green" : "amber"}>{live.length ? `Live data · synced ${new Date(last).toLocaleString()}` : "Sample data · connect YouTube for real stats"}</Badge>
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white md:text-3xl">{greet} 👋 your ASMR network is growing.</h1>
            <p className="mt-2 max-w-xl text-sm text-white/60">{top ? <>Closest to the Partner Program: <span className="text-white">{top.name}</span> at {Math.round(ypp(top))}%{toGo ? `, ${fmt(toGo)} subscribers to go` : ", subscriber goal reached"}. </> : "All channels are monetized. "}{risky ? `${risky} channel(s) have high reused-content risk.` : "No originality warnings."}</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button onClick={async () => { setSyncing(true); await sync(); setSyncing(false); }} disabled={syncing} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/80 hover:bg-white/10 disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />Sync YouTube</button>
            <button onClick={() => go("channels")} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-white/80 hover:bg-white/10">+ New Channel</button>
            <button onClick={() => go("studio")} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-indigo-600/30 hover:brightness-110"><Rocket className="h-4 w-4" />Create Video</button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.l} className="p-5">
            <div className="flex items-center justify-between text-white/45"><span className="text-xs">{s.l}</span><s.i className="h-4 w-4" /></div>
            <p className="mt-3 font-mono text-2xl font-semibold text-white">{s.v}</p>
            <p className={`mt-1 flex items-center gap-1 text-xs ${s.d.startsWith("-") ? "text-rose-400" : s.d.startsWith("+") || /\d/.test(s.d) ? "text-emerald-400" : "text-white/40"}`}>{s.d.startsWith("-") ? <TrendingDown className="h-3 w-3" /> : <TrendingUp className="h-3 w-3" />}{s.d}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHead title="Monetization Race" sub="YPP: 1,000 subs + 4,000 public watch hours (12 mo) or 10M Shorts views (90 days)" right={<button onClick={() => go("channels")} className="shrink-0 text-xs text-indigo-300 hover:text-indigo-200">All channels →</button>} />
          <div className="divide-y divide-white/5 p-2">
            {near.slice(0, 6).map((c) => (
              <button key={c.id} onClick={() => open(c.id)} className="flex w-full items-center gap-4 rounded-xl px-3 py-3 text-left hover:bg-white/[.03]">
                <div className={`h-9 w-9 shrink-0 rounded-lg bg-gradient-to-br ${c.color}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="truncate text-sm font-medium text-white">{c.name}</span><Badge tone={statusTone(c.status)}>{c.status}</Badge>{c.live ? <Badge tone="green">Live</Badge> : <Badge>Sample</Badge>}</div>
                  <p className="truncate text-xs text-white/40">{c.niche}</p>
                </div>
                <div className="hidden w-48 sm:block">
                  <div className="mb-1 flex justify-between font-mono text-[10px] text-white/45"><span>{fmt(c.subs)}/1K subs</span><span>{c.shortsViews90d > 1e6 ? `${fmt(c.shortsViews90d)}/10M` : `${fmt(c.watchHours)}/4K h`}</span></div>
                  <Bar v={ypp(c)} tone={ypp(c) > 70 ? "from-emerald-400 to-teal-500" : undefined} />
                </div>
                <span className="w-10 text-right font-mono text-sm text-white">{Math.round(ypp(c))}%</span>
              </button>
            ))}
          </div>
        </Card>

        <InsightsPanel onAction={onInsight} onViewAll={() => go("growth")} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHead title="Up Next" sub="Publishing pipeline across all channels" right={<button onClick={() => go("queue")} className="shrink-0 text-xs text-indigo-300">Open queue →</button>} />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {QUEUE.filter((q) => q.status !== "Published").slice(0, 4).map((q) => {
              const ch = channels.find((c) => c.id === q.ch);
              return (
                <div key={q.id} className="flex gap-3 rounded-xl border border-white/5 bg-white/[.02] p-3">
                  <div className={`relative aspect-video w-28 shrink-0 rounded-lg bg-gradient-to-br ${q.grad}`}><span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 font-mono text-[9px]">{q.dur}</span></div>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-xs font-medium text-white">{q.title}</p>
                    <p className="mt-1 truncate text-[11px] text-white/40">{ch?.name}</p>
                    <div className="mt-1.5 flex items-center gap-2"><Badge tone={statusTone(q.status)}>{q.status}</Badge><span className="font-mono text-[10px] text-white/40">{q.when}</span></div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <CardHead title="Fast-Monetize Playbook" sub="Rules the agent enforces on every channel" />
          <ul className="space-y-2.5 p-5 text-sm">
            {PLAYBOOK.map((p) => (
              <li key={p.t} className="flex items-start gap-2.5">{p.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-white/25" />}<span className={p.done ? "text-white/75" : "text-white/45"}>{p.t}</span></li>
            ))}
          </ul>
          <div className="px-5 pb-5"><button onClick={() => go("growth")} className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-2 text-xs text-white/70 hover:bg-white/5">Open Growth Lab <ArrowRight className="h-3 w-3" /></button></div>
        </Card>
      </div>
    </div>
  );
}
