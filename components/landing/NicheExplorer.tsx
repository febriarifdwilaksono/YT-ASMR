"use client";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { NICHES, CATEGORIES } from "@/lib/niches";

/** Public, searchable view of every supported niche (same list the app uses). */
export default function NicheExplorer() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("All");
  const list = useMemo(() => {
    const s = q.toLowerCase().trim();
    return NICHES.filter((n) => (cat === "All" || n.category === cat) && (!s || n.name.toLowerCase().includes(s)));
  }, [q, cat]);
  return (
    <div className="rounded-2xl border border-white/10 bg-card/70 p-4 backdrop-blur sm:p-6">
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2.5">
        <Search className="h-4 w-4 text-white/40" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${NICHES.length} niches: rain, whisper, restoration, mukbang…`} aria-label="Search niches" className="w-full bg-transparent text-sm outline-none placeholder:text-white/30" />
        <span className="font-mono text-xs text-white/35">{list.length}</span>
      </div>
      <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {["All", ...CATEGORIES].map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs transition ${cat === c ? "bg-indigo-500 text-white" : "bg-white/5 text-white/60 hover:bg-white/10"}`}>{c}</button>
        ))}
      </div>
      <div className="mt-4 flex max-h-72 flex-wrap content-start gap-2 overflow-y-auto pr-1">
        {list.slice(0, 240).map((n) => (
          <span key={n.name} title={n.category} className="rounded-lg border border-white/10 bg-white/[.03] px-2.5 py-1 text-xs text-white/75">{n.name}</span>
        ))}
        {list.length > 240 && <span className="px-2 py-1 text-xs text-white/40">+{list.length - 240} more, refine your search</span>}
        {!list.length && <p className="w-full py-8 text-center text-sm text-white/40">No niche matches “{q}”. You can still describe any custom concept in the Studio.</p>}
      </div>
    </div>
  );
}
