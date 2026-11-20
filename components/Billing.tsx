"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, CreditCard, AlertTriangle, Infinity as Inf } from "lucide-react";
import { Card, CardHead, Badge, Bar } from "./ui";
import { api, post } from "@/lib/api";

type Limits = { channels: number | null; videosPerMonth: number | null; members: number | null; maxResolution: string; maxDurationMin: number; parallelJobs: number | null };
type PlanDTO = { id: string; name: string; priceUsd: number; tagline: string; features: string[]; limits: Limits; purchasable?: boolean };
export type BillingDTO = {
  enabled: boolean; stripeReady: boolean; plan: PlanDTO; status: string; cancelAtPeriodEnd: boolean; hasCustomer: boolean; reason?: string;
  periodStart: number; periodEnd: number; used: { videos: number; channels: number; members: number }; plans: PlanDTO[];
};

export function useBilling(dep?: string) {
  const [b, setB] = useState<BillingDTO | null>(null);
  useEffect(() => { if (dep !== "") api<BillingDTO>("/api/billing").then(setB).catch(() => {}); }, [dep]);
  return b;
}

/** Sidebar widget: videos used this period. Hidden when billing is disabled (self-hosted). */
export function UsageWidget({ workspaceId, go }: { workspaceId: string; go: () => void }) {
  const b = useBilling(workspaceId);
  if (!b?.enabled) return null;
  const lim = b.plan.limits.videosPerMonth ?? 0, pct = lim ? (b.used.videos / lim) * 100 : 0;
  return (
    <button onClick={go} className="block w-full text-left">
      <div className="mb-1 flex justify-between font-mono text-[10px] text-white/45"><span>{b.plan.name} · videos</span><span className={pct >= 90 ? "text-amber-400" : ""}>{b.used.videos}/{lim}</span></div>
      <Bar v={pct} tone={pct >= 90 ? "from-amber-400 to-rose-500" : undefined} />
    </button>
  );
}

const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs"><span className="text-white/55">{label}</span>
        <span className="font-mono text-white/80">{used} / {limit ?? <Inf className="inline h-3 w-3" />}</span></div>
      <Bar v={limit ? pct : 4} tone={pct >= 100 ? "from-rose-500 to-rose-600" : pct >= 80 ? "from-amber-400 to-orange-500" : undefined} />
    </div>
  );
}

export function BillingPanel({ isOwner, autoPlan }: { isOwner: boolean; autoPlan?: string }) {
  const [b, setB] = useState<BillingDTO | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const started = useRef(false);
  useEffect(() => { api<BillingDTO>("/api/billing").then(setB).catch((e) => setErr(e.message)); }, []);
  // Came from a pricing CTA on the landing page → open Stripe Checkout once for that plan.
  useEffect(() => {
    if (!b || !autoPlan || started.current || !isOwner || !b.enabled || !b.stripeReady || b.plan.id === autoPlan) return;
    if (!b.plans.find((p) => p.id === autoPlan)?.purchasable) return;
    started.current = true;
    setBusy(autoPlan);
    post<{ url: string }>("/api/billing/checkout", { plan: autoPlan }).then((r) => { window.location.href = r.url; }).catch((e) => { setErr((e as Error).message); setBusy(""); });
  }, [b, autoPlan, isOwner]);
  if (!b) return err ? <Card className="p-6 text-sm text-rose-300">{err}</Card> : <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-white/30" /></div>;

  const go = async (label: string, path: string, body: object) => {
    setBusy(label); setErr("");
    try { const r = await post<{ url: string }>(path, body); window.location.href = r.url; }
    catch (e) { setErr((e as Error).message); setBusy(""); }
  };

  if (!b.enabled) return (
    <Card className="p-6">
      <p className="text-sm font-medium text-white">Billing is disabled on this server</p>
      <p className="mt-1 text-sm text-white/50">Every workspace is unlimited. That's the right setting when you run AuraFlow for your own channels. To sell AuraFlow to other people, set BILLING_ENABLED=1 plus your Stripe keys and price IDs (see .env.example).</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3"><Meter label="Videos this month" used={b.used.videos} limit={null} /><Meter label="Channel projects" used={b.used.channels} limit={null} /><Meter label="Team members" used={b.used.members} limit={null} /></div>
    </Card>
  );

  return (
    <div className="space-y-5">
      {err && <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300">{err}</p>}
      {b.reason && <p className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300"><AlertTriangle className="h-4 w-4 shrink-0" />{b.reason}</p>}
      <Card>
        <CardHead title={`Current plan: ${b.plan.name}`} sub={`Usage period ${fmtDate(b.periodStart)} – ${fmtDate(b.periodEnd)}${b.cancelAtPeriodEnd ? " · cancels at period end" : ""}`}
          right={<div className="flex items-center gap-2">
            <Badge tone={b.status === "active" || b.status === "trialing" ? "green" : b.status === "past_due" ? "amber" : "gray"}>{b.status === "none" ? "free" : b.status.replace("_", " ")}</Badge>
            {isOwner && b.hasCustomer && <button disabled={!!busy} onClick={() => go("portal", "/api/billing/portal", {})} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs hover:bg-white/5">{busy === "portal" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}Manage billing</button>}
          </div>} />
        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <Meter label="Videos this period" used={b.used.videos} limit={b.plan.limits.videosPerMonth} />
          <Meter label="Channel projects" used={b.used.channels} limit={b.plan.limits.channels} />
          <Meter label="Team members" used={b.used.members} limit={b.plan.limits.members} />
        </div>
        <p className="px-5 pb-5 text-xs text-white/40">Max {b.plan.limits.maxResolution === "4k" ? "4K" : "1080p"} · up to {b.plan.limits.maxDurationMin} min per video. Failed renders don't count toward the video limit.</p>
      </Card>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {b.plans.map((p) => {
          const current = p.id === b.plan.id;
          return (
            <Card key={p.id} className={`flex flex-col p-5 ${current ? "border-indigo-500/50 ring-1 ring-indigo-500/30" : ""}`}>
              <div className="flex items-center justify-between"><p className="font-semibold text-white">{p.name}</p>{current && <Badge tone="indigo">Current</Badge>}</div>
              <p className="mt-1 text-xs text-white/45">{p.tagline}</p>
              <p className="mt-4"><span className="font-mono text-3xl font-semibold text-white">${p.priceUsd}</span><span className="text-sm text-white/40"> / month</span></p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2 text-white/70"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{f}</li>)}</ul>
              {isOwner && !current && p.id !== "free" && (
                <button disabled={!!busy || !b.stripeReady || !p.purchasable} onClick={() => go(p.id, "/api/billing/checkout", { plan: p.id })}
                  className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-40">
                  {busy === p.id && <Loader2 className="h-4 w-4 animate-spin" />}{p.priceUsd > b.plan.priceUsd ? "Upgrade" : "Switch"} to {p.name}
                </button>
              )}
              {isOwner && !current && p.id === "free" && b.hasCustomer && <p className="mt-5 text-center text-xs text-white/40">Cancel via “Manage billing”</p>}
              {!p.purchasable && p.id !== "free" && <p className="mt-2 text-center text-[11px] text-amber-300/70">No Stripe price configured</p>}
            </Card>
          );
        })}
      </div>
      {!isOwner && <p className="text-xs text-white/40">Only workspace Owners can change the plan.</p>}
      <p className="text-xs text-white/35">Prices are charged by Stripe. Plan changes from the portal are prorated automatically.</p>
    </div>
  );
}
