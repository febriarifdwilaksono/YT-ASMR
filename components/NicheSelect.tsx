"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ChevronDown, Check, Mic, Volume2, Clock } from "lucide-react";
import { NICHES, CATEGORIES, type Category } from "@/lib/niches";

export default function NicheSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<Category | "All">("All");
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 10); }, [open]);

  const list = useMemo(() => {
    const s = q.toLowerCase().trim();
    return NICHES.filter((n) => (cat === "All" || n.category === cat) && (!s || n.name.toLowerCase().includes(s) || n.category.toLowerCase().includes(s)));
  }, [q, cat]);
  const grouped = useMemo(() => {
    const g: Record<string, typeof list> = {};
    list.forEach((n) => (g[n.category] ||= []).push(n));
    return g;
  }, [list]);
  const sel = NICHES.find((n) => n.name === value);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-left hover:border-white/20 transition">
        <span className="min-w-0">
          <span className="block text-[11px] uppercase tracking-wider text-white/40">Niche · {NICHES.length} available</span>
          <span className="block truncate text-sm font-medium text-white">{value || "Select a niche…"}</span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {sel && <span className="hidden sm:inline rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300">{sel.category}</span>}
          <ChevronDown className={`h-4 w-4 text-white/50 transition ${open ? "rotate-180" : ""}`} />
        </span>
      </button>

      {open && (
        <div className="absolute z-50 mt-2 w-full min-w-[320px] overflow-hidden rounded-xl border border-white/10 bg-[#0E1017]/95 shadow-2xl backdrop-blur-xl">
          <div className="border-b border-white/10 p-2.5">
            <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
              <Search className="h-4 w-4 text-white/40" />
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search niches… e.g. rain, whisper, restoration" className="w-full bg-transparent text-sm outline-none placeholder:text-white/30" />
              <span className="font-mono text-[11px] text-white/30">{list.length}</span>
            </div>
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {(["All", ...CATEGORIES] as const).map((c) => (
                <button key={c} onClick={() => setCat(c)} className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] transition ${cat === c ? "bg-indigo-500 text-white" : "bg-white/5 text-white/60 hover:bg-white/10"}`}>{c}</button>
              ))}
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto p-1.5">
            {Object.keys(grouped).length === 0 && <p className="p-6 text-center text-sm text-white/40">No niche matches “{q}”</p>}
            {Object.entries(grouped).map(([g, items]) => (
              <div key={g}>
                <p className="sticky top-0 bg-[#0E1017] px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/35">{g} · {items.length}</p>
                {items.map((n) => (
                  <button key={n.name} onClick={() => { onChange(n.name); setOpen(false); setQ(""); }} className={`group flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-white/5 ${value === n.name ? "bg-indigo-500/10" : ""}`}>
                    <span className="flex items-center gap-2 min-w-0">
                      {value === n.name ? <Check className="h-3.5 w-3.5 shrink-0 text-indigo-400" /> : <span className="w-3.5" />}
                      <span className="truncate text-white/85">{n.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-white/35">
                      {n.voice && <Mic className="h-3 w-3" />}{n.native && <Volume2 className="h-3 w-3" />}{n.longForm && <Clock className="h-3 w-3" />}
                      <span className="font-mono text-[10px] text-emerald-400/80">${n.rpm[0]}–{n.rpm[1]}</span>
                      <span className={`rounded px-1.5 text-[10px] ${n.competition === "Low" ? "bg-emerald-500/10 text-emerald-400" : n.competition === "Medium" ? "bg-amber-500/10 text-amber-400" : "bg-rose-500/10 text-rose-400"}`}>{n.competition}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 border-t border-white/10 px-3 py-2 text-[10px] text-white/35">
            <span className="flex items-center gap-1"><Mic className="h-3 w-3" />Voice</span><span className="flex items-center gap-1"><Volume2 className="h-3 w-3" />Native foley</span><span className="flex items-center gap-1"><Clock className="h-3 w-3" />Long-form friendly</span><span className="ml-auto">Est. RPM · competition</span>
          </div>
        </div>
      )}
    </div>
  );
}
