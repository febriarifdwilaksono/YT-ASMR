"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/** Real render-engine status for the sidebar: ffmpeg/database health plus the kie.ai credit balance (refreshed every 2 min). */
export default function EngineStatus() {
  const [ok, setOk] = useState<boolean | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  useEffect(() => {
    const load = () => {
      fetch("/api/health").then((r) => setOk(r.ok)).catch(() => setOk(false));
      api<{ ok: boolean; credits?: number | null }>("/api/kie/balance").then((r) => setCredits(typeof r.credits === "number" ? r.credits : null)).catch(() => {});
    };
    load(); const t = setInterval(load, 120e3); return () => clearInterval(t);
  }, []);
  const dot = ok === false ? "bg-rose-400" : ok ? "bg-emerald-400" : "bg-white/30";
  return (
    <div className="space-y-1.5 text-xs">
      <div className="flex items-center gap-2"><span className="relative flex h-2 w-2">{ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />}<span className={`relative inline-flex h-2 w-2 rounded-full ${dot}`} /></span>Render engine: <span className={ok === false ? "text-rose-400" : ok ? "text-emerald-400" : "text-white/50"}>{ok === false ? "Problem" : ok ? "Ready" : "Checking…"}</span></div>
      {credits !== null && <div className={`pl-4 ${credits < 100 ? "text-amber-300" : "text-white/50"}`} title="kie.ai credit balance (1 credit ≈ $0.005)">kie.ai: {credits.toFixed(0)} credits (~${(credits / 200).toFixed(2)}){credits < 100 ? " · top up soon" : ""}</div>}
    </div>
  );
}
