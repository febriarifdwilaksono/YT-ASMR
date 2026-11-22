import type { ReactNode } from "react";
export const Card = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <div className={`rounded-2xl border border-white/10 bg-card/80 backdrop-blur ${className}`}>{children}</div>
);
export const CardHead = ({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) => (
  <div className="flex items-start justify-between gap-3 px-5 pt-5">
    <div><h3 className="text-sm font-semibold text-white">{title}</h3>{sub && <p className="mt-0.5 text-xs text-white/45">{sub}</p>}</div>{right}
  </div>
);
const TONES: Record<string, string> = {
  green: "bg-emerald-500/10 text-emerald-400 ring-emerald-500/20", amber: "bg-amber-500/10 text-amber-400 ring-amber-500/20",
  rose: "bg-rose-500/10 text-rose-400 ring-rose-500/20", indigo: "bg-indigo-500/10 text-indigo-300 ring-indigo-500/20",
  sky: "bg-sky-500/10 text-sky-300 ring-sky-500/20", gray: "bg-white/5 text-white/60 ring-white/10",
};
export const Badge = ({ children, tone = "gray" }: { children: ReactNode; tone?: string }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${TONES[tone]}`}>{children}</span>
);
export const Bar = ({ v, tone = "from-indigo-500 to-violet-600" }: { v: number; tone?: string }) => (
  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5"><div className={`h-full rounded-full bg-gradient-to-r ${tone} transition-all duration-700`} style={{ width: `${Math.min(100, v)}%` }} /></div>
);
export const Toggle = ({ on, set }: { on: boolean; set: (b: boolean) => void }) => (
  <button onClick={() => set(!on)} className={`relative h-5 w-9 rounded-full transition ${on ? "bg-indigo-500" : "bg-white/15"}`}>
    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
  </button>
);
export const Seg = <T extends string>({ opts, v, set }: { opts: T[]; v: T; set: (t: T) => void }) => (
  <div className="inline-flex rounded-lg border border-white/10 bg-white/[.03] p-0.5">
    {opts.map((o) => <button key={o} onClick={() => set(o)} className={`rounded-md px-2.5 py-1 text-xs transition ${v === o ? "bg-white/10 text-white" : "text-white/50 hover:text-white/80"}`}>{o}</button>)}
  </div>
);
export const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);
export const statusTone = (s: string) => ({ Monetized: "green", Published: "green", Growing: "indigo", Scheduled: "indigo", "Warming Up": "sky", Rendering: "amber", Queued: "sky", "Review Pending": "amber", "Private Draft": "gray", Paused: "rose", Failed: "rose" } as Record<string, string>)[s] || "gray";
