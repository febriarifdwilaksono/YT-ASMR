"use client";
import { useMemo, useState } from "react";
import { Plus, Search, X, Youtube, Settings2, Play, ShieldAlert } from "lucide-react";
import { Card, Badge, Bar, Seg, fmt, statusTone } from "./ui";
import NicheSelect from "./NicheSelect";
import { findNiche, CATEGORIES } from "@/lib/niches";
import type { Channel } from "@/lib/data";
import { ypp } from "./Overview";

const COLORS = ["from-sky-500 to-indigo-600", "from-pink-500 to-fuchsia-600", "from-emerald-400 to-teal-700", "from-amber-400 to-orange-600", "from-violet-400 to-indigo-700", "from-cyan-400 to-purple-600"];

export default function Channels({ channels, setChannels, open, configure }: { channels: Channel[]; setChannels: (c: Channel[]) => void; open: (id: string) => void; configure: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All categories");
  const [status, setStatus] = useState<"All" | "Monetized" | "Growing" | "Needs attention">("All");
  const [modal, setModal] = useState(false);

  const list = useMemo(() => channels.filter((c) => {
    const s = q.toLowerCase();
    const n = findNiche(c.niche);
    return (!s || c.name.toLowerCase().includes(s) || c.niche.toLowerCase().includes(s)) &&
      (cat === "All categories" || n?.category === cat) &&
      (status === "All" || (status === "Monetized" ? c.status === "Monetized" : status === "Growing" ? ["Growing", "Warming Up"].includes(c.status) : c.risk > 30 || ["Paused", "Review Pending"].includes(c.status)));
  }), [channels, q, cat, status]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2">
          <Search className="h-4 w-4 text-white/40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search channel or niche…" className="w-full bg-transparent text-sm outline-none placeholder:text-white/30" />
        </div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="rounded-xl border border-white/10 bg-card px-3 py-2 text-sm text-white/80 outline-none">
          <option>All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <Seg opts={["All", "Monetized", "Growing", "Needs attention"]} v={status} set={setStatus} />
        <button onClick={() => setModal(true)} className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-medium text-white hover:brightness-110"><Plus className="h-4 w-4" />New Channel Project</button>
      </div>

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {list.map((c) => {
          const p = ypp(c);
          return (
            <Card key={c.id} className="group p-5 transition hover:border-white/20">
              <div className="flex items-start gap-3">
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${c.color} text-sm font-bold`}>{c.name[0]}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><p className="truncate font-medium text-white">{c.name}</p></div>
                  <p className="truncate text-xs text-white/40">{c.handle} · {c.language}</p>
                </div>
                <Badge tone={statusTone(c.status)}>{c.status}</Badge>
              </div>
              <div className="mt-4 flex flex-wrap gap-1.5">
                <Badge tone="indigo">{c.niche}</Badge>
                <Badge>{findNiche(c.niche)?.category ?? "Custom"}</Badge>
                {c.risk > 30 && <Badge tone="rose"><ShieldAlert className="h-3 w-3" />Risk {c.risk}%</Badge>}
                {c.live ? <Badge tone="green">Live · {new Date(c.lastSync!).toLocaleDateString()}</Badge> : <Badge>Sample data</Badge>}
                {c.syncError && <Badge tone="amber">Sync failed</Badge>}
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[["Subs", fmt(c.subs)], ["Views 28d", fmt(c.views28d)], ["CTR", c.ctr + "%"], ["AVD", c.avd]].map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-white/[.03] py-2"><p className="font-mono text-sm text-white">{v}</p><p className="text-[10px] text-white/40">{l}</p></div>
                ))}
              </div>
              {c.daily && c.daily.length > 1 && <Spark data={c.daily.map((d) => d.v)} />}
              <div className="mt-4">
                {c.status === "Monetized" ? (
                  <p className="flex items-center justify-between text-xs"><span className="text-white/45">Revenue 28d</span><span className="font-mono text-emerald-400">${fmt(c.revenue28d)} · RPM ${c.rpm}</span></p>
                ) : (
                  <><div className="mb-1 flex justify-between text-[11px] text-white/45"><span>YPP progress</span><span className="font-mono">{Math.round(p)}%</span></div><Bar v={p} /></>
                )}
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3 text-xs">
                <span className="text-white/45">{c.cadence} · <span className="text-white/75">{(c as { autopilot?: boolean; autopilotAt?: number }).autopilot && (c as { autopilotAt?: number }).autopilotAt ? "Autopilot on" : "Manual uploads"}</span></span>
                <span className="flex gap-1">
                  <button title="Channel settings" onClick={() => configure(c.id)} className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white"><Settings2 className="h-4 w-4" /></button>
                  <button title="Open in Studio" onClick={() => open(c.id)} className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-white/80 hover:bg-white/10"><Play className="h-3 w-3" />Studio</button>
                </span>
              </div>
            </Card>
          );
        })}
        <button onClick={() => setModal(true)} className="flex min-h-[260px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-white/10 text-white/40 transition hover:border-indigo-500/50 hover:text-indigo-300">
          <Plus className="h-6 w-6" /><span className="text-sm">Add channel project</span><span className="text-xs text-white/30">Connect a YouTube account & pick a niche</span>
        </button>
      </div>

      {modal && <NewChannel onClose={() => setModal(false)} onCreate={(c) => { setChannels([...channels, c]); setModal(false); }} idx={channels.length} />}
    </div>
  );
}

function NewChannel({ onClose, onCreate, idx }: { onClose: () => void; onCreate: (c: Channel) => void; idx: number }) {
  const [name, setName] = useState("");
  const [niche, setNiche] = useState("");
  const [lang, setLang] = useState("English (US)");
  const [cadence, setCadence] = useState<"Daily" | "Every 2 days" | "3× / week">("Daily");
  const [shorts, setShorts] = useState<"Off" | "1/day" | "3/day">("3/day");
  const n = findNiche(niche);
  const ok = name.trim() && niche;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0E1017] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div><h3 className="font-semibold text-white">New Channel Project</h3><p className="text-xs text-white/45">Each channel gets its own strategy, voice, schedule and brand.</p></div>
          <button onClick={onClose} className="rounded-lg p-1 text-white/50 hover:bg-white/5"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4 p-5">
          <label className="block"><span className="text-xs text-white/50">Channel name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Midnight Rain Studio" className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500/60" />
          </label>
          <NicheSelect value={niche} onChange={setNiche} />
          {n && (
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-center text-xs">
              <div><p className="font-mono text-emerald-400">${n.rpm[0]}–{n.rpm[1]}</p><p className="text-white/40">Est. RPM</p></div>
              <div><p className="text-white">{n.competition}</p><p className="text-white/40">Competition</p></div>
              <div><p className="text-white">{n.voice ? "AI Voice" : n.native ? "Native Foley" : "Soundscape"}</p><p className="text-white/40">Audio mode</p></div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block"><span className="text-xs text-white/50">Target language / market</span>
              <select value={lang} onChange={(e) => setLang(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-card px-3 py-2.5 text-sm outline-none">
                {["English (US)", "English (UK)", "Japanese", "Korean", "German", "Spanish", "Portuguese (BR)", "Bahasa Indonesia"].map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            <div><span className="text-xs text-white/50">YouTube account</span>
              <p className="mt-1 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2.5 text-xs text-white/60"><Youtube className="h-4 w-4 shrink-0 text-rose-500" />Connect after creating: Settings → YouTube Accounts</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-white/50">Long-form cadence</span><Seg opts={["Daily", "Every 2 days", "3× / week"]} v={cadence} set={setCadence} /></div>
          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-white/50">Shorts funnel</span><Seg opts={["Off", "1/day", "3/day"]} v={shorts} set={setShorts} /></div>
        </div>
        <div className="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-white/60 hover:bg-white/5">Cancel</button>
          <button disabled={!ok} onClick={() => onCreate({
            id: "c" + Date.now(), name: name.trim(), handle: "@" + name.toLowerCase().replace(/[^a-z0-9]/g, ""), niche, color: COLORS[idx % COLORS.length], status: "Warming Up",
            subs: 0, watchHours: 0, shortsViews90d: 0, views28d: 0, rpm: 0, revenue28d: 0, cadence: `${cadence} · 21:00 local` + (shorts !== "Off" ? ` + Shorts ${shorts}` : ""), nextUpload: "Tomorrow 21:00",
            uploads: 0, ctr: 0, avd: "0:00", risk: 0, language: lang, persona: n?.voice ? "Soft AI voice (ElevenLabs)" : "No talking",
          })} className="rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40">Create Project</button>
        </div>
      </div>
    </div>
  );
}

function Spark({ data }: { data: number[] }) {
  const max = Math.max(...data, 1), w = 300, h = 40;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(" ");
  return (
    <div className="mt-4">
      <div className="mb-1 flex justify-between text-[10px] text-white/40"><span>Daily views · 28d</span><span className="font-mono">{fmt(data[data.length - 1])} yesterday</span></div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-10 w-full">
        <polygon points={`0,${h} ${pts} ${w},${h}`} className="fill-indigo-500/15" />
        <polyline points={pts} fill="none" strokeWidth="1.5" className="stroke-indigo-400" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
