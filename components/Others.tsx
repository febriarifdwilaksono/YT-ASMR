"use client";
import { useEffect, useRef, useState } from "react";
import { api, post, uploadUrl } from "@/lib/api";
import { Picker } from "./ManualAssets";
import { UpdatePanel } from "./AppUpdate";
import { Eye, Pencil, Send, Trash2, RotateCcw, Activity, Link2, KeyRound, CheckCircle2, Loader2, Youtube, Users, ShieldCheck, Clock, Image as ImageIcon, Type, TrendingUp, Flame, Ban } from "lucide-react";
import { Card, CardHead, Badge, Bar, Seg, Toggle, statusTone } from "./ui";
import { type Channel } from "@/lib/data";
import NicheSelect from "./NicheSelect";
import { InsightsBoard, type Insight } from "./Insights";
import { NotificationSettings } from "./Notifications";
import { BillingPanel } from "./Billing";
import AiModels from "./AiModels";
import { nextPrimeTime } from "@/lib/schedule";

/* ---------------- QUEUE (components/Queue.tsx) ---------------- */
export { Queue } from "./Queue";

/* ---------------- GROWTH LAB ---------------- */
export function Growth({ channel, onInsight }: { channel: Channel; onInsight: (i: Insight) => void }) {
  const [title, setTitle] = useState("Heavy Rain on a Tin Roof Cabin — 2 Hours of Deep Sleep");
  const [variants, setVariants] = useState<string[]>([]);
  const [genBusy, setGenBusy] = useState(false);
  const [genErr, setGenErr] = useState("");
  const [genBy, setGenBy] = useState("");
  const len = title.length;
  const score = Math.min(100, 40 + (len >= 40 && len <= 70 ? 25 : 0) + (/\d/.test(title) ? 10 : 0) + (/sleep|relax|study|focus|anxiety|tingles/i.test(title) ? 15 : 0) + (/[—|]/.test(title) ? 10 : 0));
  return (
    <div className="space-y-6">
      <InsightsBoard onAction={onInsight} />
      <p className="pt-2 text-sm text-white/50">Growth tools for <span className="text-white">{channel.name}</span> · {channel.niche}</p>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHead title="Originality & Policy Shield" sub="YouTube inauthentic / reused content checks" right={<ShieldCheck className="h-4 w-4 text-emerald-400" />} />
          <div className="space-y-4 p-5">
            <div className="flex items-end gap-2"><span className="font-mono text-4xl font-semibold text-white">{100 - channel.risk}</span><span className="pb-1 text-sm text-white/45">/ 100 originality (last video)</span></div>
            <Bar v={100 - channel.risk} tone={channel.risk >= 30 ? "from-amber-400 to-orange-500" : "from-emerald-400 to-teal-500"} />
            <div className="space-y-1.5 text-xs text-white/55">
              <p className="text-white/75">How the check scores each video before upload:</p>
              <p>• fewer than 4 scenes: +30 risk</p>
              <p>• same title as one of the channel&apos;s last 10 videos: +40 risk</p>
              <p>• no random trigger sounds (one static loop): +20 risk</p>
              <p>Risk 30% or more → uploaded as a private draft for you to review.</p>
            </div>
            <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-300">YouTube judges repetition across the whole channel: vary place, time of day, weather and sound layers between videos, and add something of your own (intro, voice note, branding).</p>
          </div>
        </Card>
        <Card>
          <CardHead title="Title Lab" sub="Live CTR-potential score" right={<Type className="h-4 w-4 text-white/40" />} />
          <div className="space-y-4 p-5">
            <textarea value={title} onChange={(e) => setTitle(e.target.value)} rows={3} className="w-full resize-none rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm outline-none focus:border-indigo-500/50" />
            <div className="flex items-center justify-between text-xs"><span className={len > 70 ? "text-rose-400" : "text-white/45"}>{len}/70 chars</span><span className="font-mono text-white">Score {score}</span></div>
            <Bar v={score} tone={score > 75 ? "from-emerald-400 to-teal-500" : undefined} />
            <div className="space-y-1.5">
              <p className="text-[11px] uppercase tracking-wider text-white/35">AI variants</p>
              <button disabled={genBusy} onClick={async () => { setGenBusy(true); setGenErr(""); try { const r = await post<{ titles: string[]; provider: string }>("/api/titles", { channelId: channel.id, title }); setVariants(r.titles); setGenBy(r.provider); } catch (e) { setGenErr((e as Error).message); } setGenBusy(false); }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 py-1.5 text-xs text-white/75 hover:bg-white/5 disabled:opacity-50">{genBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Generate 3 variants with AI</button>
              {genErr && <p className="text-[11px] text-rose-300">{genErr}</p>}
              {variants.map((v) => (
                <button key={v} onClick={() => setTitle(v)} className="block w-full truncate rounded-lg bg-white/[.03] px-3 py-2 text-left text-xs text-white/75 hover:bg-white/[.06]">{v}</button>
              ))}
              {genBy && <p className="text-[10px] text-white/30">by {genBy}</p>}
            </div>
          </div>
        </Card>
        <Card>
          <CardHead title="Publishing time" sub="When scheduled videos go live" right={<Clock className="h-4 w-4 text-white/40" />} />
          <div className="space-y-3 p-5 text-xs text-white/60">
            <p>Scheduled videos go public at <span className="text-white">21:00 New York time</span> = <span className="text-white">{nextPrimeTime().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}</span> on your clock, one slot per channel per day (a second video moves to the next day).</p>
            <p>Sleep and ambience audiences watch mostly in the evening and at night. Publishing a few hours before that gives YouTube time to process HD/4K and index the video.</p>
            <p className="text-white/40">Your own audience hours are in YouTube Studio → Analytics → Audience → &quot;When your viewers are on YouTube&quot;.</p>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------------- SETTINGS ---------------- */
type SettingsDTO = Record<string, unknown> & { previewMode?: boolean; youtube?: Record<string, { connected: boolean }> };
function KeyRow({ label, hint, field, service, settings, onSaved }: { label: string; hint: string; field: string; service: string; settings: SettingsDTO | null; onSaved: (s: SettingsDTO) => void }) {
  const [state, setState] = useState<"idle" | "testing" | "ok" | "fail">("idle");
  const [val, setVal] = useState("");
  const saved = (settings?.[field] as string) || "";
  useEffect(() => setVal(saved), [saved]);
  const save = async () => { if (val !== saved) onSaved(await post<SettingsDTO>("/api/settings", { [field]: val }, "PUT")); };
  const [info, setInfo] = useState("");
  const test = async () => {
    setState("testing"); setInfo("");
    try {
      await save();
      const r = await post<{ ok: boolean; error?: string; credits?: number | null; model?: string }>("/api/settings/test", { service });
      setState(r.ok ? "ok" : "fail");
      setInfo(r.ok ? (typeof r.credits === "number" ? `Balance: ${r.credits.toFixed(1)} credits (~$${(r.credits / 200).toFixed(2)})` : r.model ? `Model: ${r.model}` : "") : r.error || "");
    } catch (e) { setState("fail"); setInfo((e as Error).message); }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><p className="text-sm font-medium text-white">{label}</p>
        {state === "ok" ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Connected</Badge> : state === "fail" ? <Badge tone="rose">Failed</Badge> : saved ? <Badge>Saved</Badge> : <Badge tone="amber">Not set · offline fallback</Badge>}</div>
      <p className="text-xs text-white/40">{hint}</p>
      {info && <p className={`text-xs ${state === "fail" ? "text-rose-300" : "text-emerald-300"}`}>{info}</p>}
      <div className="flex gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-white/[.03] px-3"><KeyRound className="h-4 w-4 text-white/30" /><input type={field === "webhookUrl" ? "text" : "password"} value={val} onChange={(e) => setVal(e.target.value)} onBlur={save} placeholder="Paste key…" className="w-full bg-transparent py-2.5 font-mono text-sm outline-none" /></div>
        <button onClick={test} className="flex w-36 items-center justify-center gap-2 rounded-xl border border-white/10 text-xs text-white/75 hover:bg-white/5">{state === "testing" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Test Connection</button>
      </div>
    </div>
  );
}

type Member = { id: string; name: string; email: string; role: string };
const RANK: Record<string, number> = { Viewer: 0, Reviewer: 1, Editor: 2, Owner: 3 };

function Team({ isOwner }: { isOwner: boolean }) {
  type Invite = { id: string; email: string; role: string; createdAt: number; expiresAt: number };
  const [list, setList] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Editor");
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => {
    api<Member[]>("/api/members").then(setList).catch(() => {});
    if (isOwner) api<Invite[]>("/api/invites").then(setInvites).catch(() => {});
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const invite = async (em: string, r: string) => {
    setMsg(null); setBusy(true);
    try {
      const res = await post<{ invited?: boolean; added?: boolean; emailed?: boolean; emailError?: string; link?: string }>("/api/members", { email: em, role: r });
      if (res.invited) setMsg(res.emailed ? { ok: true, text: `Invitation emailed to ${em}. It expires in 7 days.` }
        : { ok: true, text: `Invitation created for ${em}, but no email was sent${res.emailError ? ` (${res.emailError})` : " (SMTP is not configured on the server)"}. Send them this link yourself, it is shown only once:`, link: res.link });
      else setMsg({ ok: true, text: `${em} already had an account and was added as ${r}.` });
      setEmail(""); load();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const setMemberRole = async (em: string, r: string | null) => {
    setMsg(null);
    try { await post("/api/members", { email: em, role: r }); load(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  const cancel = async (id: string) => { await api(`/api/invites?id=${id}`, { method: "DELETE" }).catch(() => {}); load(); };
  const days = (t: number) => Math.max(0, Math.ceil((t - Date.now()) / 864e5));
  return (
    <div className="space-y-5">
      <Card>
        <CardHead title="Workspace Members" sub="Owner: everything · Editor: channels & videos · Reviewer/Viewer: read-only" />
        {isOwner && (
          <form onSubmit={(e) => { e.preventDefault(); if (email) invite(email.trim(), role); }} className="flex flex-col gap-2 px-5 pt-4 sm:flex-row">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@email.com" className="flex-1 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm outline-none" />
            <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-xl border border-white/10 bg-card px-3 py-2 text-sm outline-none">{["Editor", "Reviewer", "Viewer", "Owner"].map((r) => <option key={r}>{r}</option>)}</select>
            <button disabled={busy || !email} className="flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-sm disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Users className="h-4 w-4" />}Invite</button>
          </form>
        )}
        {msg && (
          <div className={`mx-5 mt-3 rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>
            {msg.text}
            {msg.link && <div className="mt-2 flex gap-2"><input readOnly value={msg.link} onFocus={(e) => e.target.select()} className="flex-1 rounded-md bg-black/30 px-2 py-1 font-mono text-[11px] text-white/80 outline-none" /><button onClick={() => navigator.clipboard?.writeText(msg.link!)} className="rounded-md bg-white/10 px-2 text-white">Copy</button></div>}
          </div>
        )}
        <div className="divide-y divide-white/5 p-2">
          {list.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-sm">{m.name[0]?.toUpperCase()}</div>
              <div className="min-w-0 flex-1"><p className="truncate text-sm text-white">{m.name}</p><p className="truncate text-xs text-white/40">{m.email}</p></div>
              {isOwner ? (
                <select value={m.role} onChange={(e) => setMemberRole(m.email, e.target.value === "Remove" ? null : e.target.value)} className="rounded-lg border border-white/10 bg-card px-2 py-1 text-xs outline-none">{["Owner", "Editor", "Reviewer", "Viewer", "Remove"].map((r) => <option key={r}>{r}</option>)}</select>
              ) : <Badge tone={m.role === "Owner" ? "indigo" : "gray"}>{m.role}</Badge>}
            </div>
          ))}
          {invites.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-white/20 text-sm text-white/40">?</div>
              <div className="min-w-0 flex-1"><p className="truncate text-sm text-white/70">{i.email}</p><p className="text-xs text-white/35">Invited as {i.role} · expires in {days(i.expiresAt)} day(s)</p></div>
              <Badge tone="amber">Pending</Badge>
              <button onClick={() => invite(i.email, i.role)} className="rounded-lg border border-white/10 px-2 py-1 text-xs text-white/70 hover:bg-white/5">Resend</button>
              <button onClick={() => cancel(i.id)} className="rounded-lg border border-white/10 px-2 py-1 text-xs text-rose-300/80 hover:bg-white/5">Cancel</button>
            </div>
          ))}
        </div>
      </Card>
      <ChangePassword />
      <DangerZone />
    </div>
  );
}

function ChangePassword() {
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    if (f.next !== f.again) return setMsg({ ok: false, text: "The new passwords don't match" });
    setBusy(true);
    try { await post("/api/auth/password", { current: f.current, next: f.next }); setF({ current: "", next: "", again: "" }); setMsg({ ok: true, text: "Password changed. All your other devices were signed out." }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false);
  };
  const input = "rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm outline-none focus:border-indigo-500/50";
  return (
    <Card>
      <CardHead title="Your account" sub="Changing your password signs out every other device" />
      <form onSubmit={submit} className="grid gap-3 p-5 md:grid-cols-4">
        <input type="password" autoComplete="current-password" required placeholder="Current password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} className={input} />
        <input type="password" autoComplete="new-password" required minLength={8} placeholder="New password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} className={input} />
        <input type="password" autoComplete="new-password" required placeholder="Repeat new password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} className={input} />
        <button disabled={busy} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm hover:bg-white/5 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Change password</button>
        {msg && <p className={`md:col-span-4 rounded-lg px-3 py-2 text-xs ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-rose-500/10 text-rose-300"}`}>{msg.text}</p>}
      </form>
    </Card>
  );
}

function YouTubeAccounts({ channels, st, setSt, isOwner }: { channels: Channel[]; st: SettingsDTO | null; setSt: (s: SettingsDTO) => void; isOwner: boolean }) {
  const hasClient = !!st?.googleClientId && !!st?.googleClientSecret;
  const ws = typeof window !== "undefined" ? localStorage.getItem("af_ws") || "" : "";
  const yt = (st?.youtube || {}) as Record<string, { connected: boolean; title?: string; avatar?: string }>;
  return (
    <div className="space-y-5">
      <Card>
        <CardHead title="Google OAuth App" sub="Google Cloud Console → enable YouTube Data API v3 → OAuth client (Web application)" />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          <label className="block"><span className="text-xs text-white/50">Client ID</span>
            <input key={String(st?.googleClientId)} disabled={!isOwner} defaultValue={(st?.googleClientId as string) || ""} onBlur={async (e) => setSt(await post<SettingsDTO>("/api/settings", { googleClientId: e.target.value }, "PUT"))} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 font-mono text-xs outline-none" /></label>
          <label className="block"><span className="text-xs text-white/50">Client Secret</span>
            <input key={String(st?.googleClientSecret)} type="password" disabled={!isOwner} defaultValue={(st?.googleClientSecret as string) || ""} onBlur={async (e) => { if (!e.target.value.startsWith("••••")) setSt(await post<SettingsDTO>("/api/settings", { googleClientSecret: e.target.value }, "PUT")); }} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 font-mono text-xs outline-none" /></label>
          <p className="text-xs text-white/40 md:col-span-2">Authorized redirect URI: <code className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-white/70">{typeof window !== "undefined" ? window.location.origin : ""}/api/youtube/callback</code></p>
        </div>
      </Card>
      <Card>
        <CardHead title="Connected YouTube Channels" sub="One Google sign-in per channel project" />
        <div className="divide-y divide-white/5 p-2">
          {channels.map((c) => {
            const y = yt[c.id];
            return (
              <div key={c.id} className="flex flex-wrap items-center gap-3 px-3 py-3">
                {y?.avatar ? <img src={y.avatar} alt="" className="h-9 w-9 rounded-full" /> : <div className={`flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br ${c.color} text-sm font-bold`}>{c.name[0]}</div>}
                <div className="min-w-0 flex-1"><p className="truncate text-sm text-white">{c.name}</p><p className="truncate text-xs text-white/40">{y?.connected ? `→ ${y.title || "YouTube channel"}` : "Not connected"}</p></div>
                {y?.connected && <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Connected</Badge>}
                {isOwner && y?.connected && <button onClick={async () => { if (!confirm(`Disconnect ${c.name}? AuraFlow forgets its Google token and deletes its synced analytics.`)) return; await post("/api/youtube/disconnect", { channelId: c.id }); setSt(await api<SettingsDTO>("/api/settings")); }} className="rounded-lg border border-white/10 px-2 py-1.5 text-xs text-rose-300/80 hover:bg-white/5">Disconnect</button>}
                {isOwner && (
                  <a href={hasClient ? `/api/youtube/connect?ws=${ws}&channel=${c.id}` : undefined} onClick={(e) => { if (!hasClient) { e.preventDefault(); alert("Save your Google Client ID & Secret above first."); } }}
                    className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5"><Youtube className="h-4 w-4 text-rose-500" />{y?.connected ? "Reconnect" : "Connect with Google"}</a>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}

function Treatment({ channel, canEdit }: { channel: Channel; canEdit: boolean }) {
  const c = channel as Channel & { brandGuide?: string; brandName?: string; brandLogo?: string; autopilot?: boolean; autopilotAt?: number; autopilotPerDay?: number; requireReview?: boolean };
  // Autopilot spends kie.ai credits on its own, so it is only on when the user switched it on
  type F = { niche: string; language: string; persona: string; cadence: string; brandGuide: string; brandName: string; brandLogo: string; autopilot: boolean; autopilotAt?: number; autopilotPerDay: number; requireReview: boolean };
  const formOf = (x: typeof c): F => ({ niche: x.niche, language: x.language, persona: x.persona, cadence: x.cadence, brandGuide: x.brandGuide ?? "", brandName: x.brandName ?? "", brandLogo: x.brandLogo ?? "", autopilot: x.autopilot === true && typeof x.autopilotAt === "number", autopilotAt: x.autopilotAt, autopilotPerDay: x.autopilotPerDay ?? 1, requireReview: x.requireReview === true });
  const [f, setF] = useState<F>(formOf(c));
  const base = useRef<F>(formOf(c)); // what the server has, to send only real changes
  const [saved, setSaved] = useState<"" | "ok" | string>("");
  // the channel list in the parent can be older than the server: load this channel fresh, so a stale form never overwrites newer settings
  useEffect(() => { api<typeof c>(`/api/channels/${c.id}`).then((x) => { base.current = formOf(x); setF(formOf(x)); }).catch(() => {}); }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // connected YouTube channel: its name and avatar are the watermark when nothing is set here
  const [yt, setYt] = useState<{ title?: string; avatar?: string } | null>(null);
  useEffect(() => { api<{ youtube?: Record<string, { title?: string; avatar?: string }> }>("/api/settings").then((s) => setYt(s.youtube?.[c.id] ?? null)).catch(() => {}); }, [c.id]);
  const save = async () => {
    const patch = Object.fromEntries(Object.entries(f).filter(([k, v]) => base.current[k as keyof F] !== v));
    if (!Object.keys(patch).length) { setSaved("ok"); setTimeout(() => setSaved(""), 1500); return; }
    try { await post(`/api/channels/${c.id}`, patch, "PATCH"); base.current = { ...f }; setSaved("ok"); setTimeout(() => setSaved(""), 2000); }
    catch (e) { setSaved((e as Error).message); }
  };
  return (
    <Card>
      <CardHead title={`Treatment · ${c.name}`} sub="Settings that apply only to this channel project (fed to the AI Director)" right={canEdit ? <button onClick={save} className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs">{saved === "ok" ? "Saved ✓" : "Save changes"}</button> : <Badge>Read-only</Badge>} />
      {saved && saved !== "ok" && <p className="mx-5 rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">Not saved: {saved}</p>}
      <div className="grid gap-5 p-5 md:grid-cols-2">
        <div><span className="text-xs text-white/50">Niche</span><div className="mt-1"><NicheSelect value={f.niche} onChange={(niche) => setF({ ...f, niche })} /></div></div>
        {([["language", "Target market"], ["persona", "Voice persona"], ["cadence", "Upload cadence"]] as const).map(([k, l]) => (
          <label key={k} className="block"><span className="text-xs text-white/50">{l}</span><input disabled={!canEdit} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500/50" /></label>
        ))}
        <label className="block md:col-span-2"><span className="text-xs text-white/50">Brand & style guide</span><textarea disabled={!canEdit} rows={3} value={f.brandGuide} placeholder="e.g. Moody cinematic, warm amber interior vs cold blue exterior, no faces, no text." onChange={(e) => setF({ ...f, brandGuide: e.target.value })} className="mt-1 w-full resize-none rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm outline-none" /></label>
        <div className="rounded-xl border border-white/5 bg-white/[.02] px-4 py-3 md:col-span-2">
          <span className="text-sm text-white/80">Video watermark<span className="block text-[11px] text-white/45">Your channel logo and name in the bottom-right corner of every video (and centred on the Short), for the whole length. Left empty: the YouTube channel name and avatar are used. Press Save changes after editing.</span></span>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/70 bg-white/5">
              {f.brandLogo || yt?.avatar ? <img src={f.brandLogo ? uploadUrl(f.brandLogo) : yt!.avatar!.replace(/=s\d+(-|$)/, "=s240$1")} alt="Channel logo" className="h-full w-full object-cover" /> : <span className="text-xl font-semibold text-white/60">{(f.brandName || c.name).replace(/[^\p{L}\p{N}]/gu, "").charAt(0).toUpperCase() || "?"}</span>}
            </div>
            {canEdit && <div className="w-48 space-y-1.5">
              <Picker accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" label={f.brandLogo ? "Replace logo" : "Upload logo"} onDone={([u]) => { if (u.kind !== "image") { alert("Please upload an image (png, jpg, webp)."); return; } setF((v) => ({ ...v, brandLogo: u.id })); }} />
              {f.brandLogo && <button type="button" onClick={() => setF({ ...f, brandLogo: "" })} className="w-full text-[11px] text-white/45 hover:text-rose-300">Remove logo (use YouTube avatar)</button>}
            </div>}
            <label className="block min-w-[200px] flex-1"><span className="text-xs text-white/50">Channel name on video</span><input disabled={!canEdit} maxLength={40} value={f.brandName} placeholder={(yt?.title || c.name).split(/\s+[-|·•–—]\s+/)[0]} onChange={(e) => setF({ ...f, brandName: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500/50" /></label>
          </div>
          <p className="mt-2 text-[11px] text-white/35">Square logo, at least 256×256 px, is best (it is shown round). Applies to videos rendered from now on.</p>
        </div>
        <div className="rounded-xl border border-white/5 bg-white/[.02] px-4 py-3 md:col-span-2">
          <div className="flex items-center justify-between gap-3"><span className="text-sm text-white/80">Autopilot: make new videos by itself</span><Toggle on={f.autopilot} set={(b) => canEdit && setF({ ...f, autopilot: b, autopilotAt: b ? Date.now() : undefined })} /></div>
          <p className="mt-1 text-[11px] leading-relaxed text-white/45">While AuraFlow is running, it creates up to <input type="number" min={1} max={6} disabled={!canEdit} value={f.autopilotPerDay} onChange={(e) => setF({ ...f, autopilotPerDay: Math.max(1, Math.min(6, Number(e.target.value) || 1)) })} className="w-10 rounded bg-black/30 px-1 text-center font-mono text-white outline-none" /> video(s) per day for this channel, one at a time, each with a fresh concept and the settings of your last video. It costs kie.ai credits per video and pauses (with a notification) when the balance gets low or a video fails.</p>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[.02] px-4 py-3 md:col-span-2"><span className="text-sm text-white/80">Require human review before publish<span className="block text-[11px] text-white/45">On: every video is uploaded as a private draft; you publish it from the Queue.</span></span><Toggle on={f.requireReview} set={(b) => canEdit && setF({ ...f, requireReview: b })} /></div>
      </div>
    </Card>
  );
}

export function Settings({ channels, channel, role, initialTab, autoPlan }: { channels: Channel[]; channel?: Channel; role: string; initialTab?: string; autoPlan?: string }) {
  const isOwner = role === "Owner";
  const tabs = ["Channel Treatment", "API Keys", "AI Models", "YouTube Accounts", "Notifications", "Team", "Billing & Usage"] as const;
  const [tab, setTab] = useState<(typeof tabs)[number]>((tabs as readonly string[]).includes(initialTab || "") ? (initialTab as (typeof tabs)[number]) : channel ? "Channel Treatment" : "API Keys");
  const [st, setSt] = useState<SettingsDTO | null>(null);
  useEffect(() => { if (RANK[role] >= 2) api<SettingsDTO>("/api/settings").then(setSt).catch(() => {}); }, [role]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3"><div className="max-w-full overflow-x-auto"><Seg opts={[...tabs]} v={tab} set={setTab} /></div><Badge tone="indigo">Your role: {role}</Badge></div>
      {tab === "Channel Treatment" && (channel ? <Treatment key={channel.id} channel={channel} canEdit={RANK[role] >= 2} /> : <Card className="p-8 text-center text-sm text-white/50">Create a channel project first.</Card>)}
      {tab === "API Keys" && (!isOwner ? <Card className="p-8 text-center text-sm text-white/50">Only workspace Owners can view or change API keys.</Card> : (
        <Card>
          <StorageStatus />
          <UpdatePanel />
          <DiskUsage />
          <div className="flex items-center justify-between gap-4 border-b border-white/5 p-5">
            <div><p className="text-sm font-medium text-white">Preview mode</p><p className="text-xs text-white/45">Renders a ~30s 720p test video (minutes → seconds) and skips the YouTube upload. Turn off for real 1–2 hour renders.</p></div>
            <Toggle on={!!st?.previewMode} set={async (b) => setSt(await post<SettingsDTO>("/api/settings", { previewMode: b }, "PUT"))} />
          </div>
          <div className="grid gap-6 p-5 lg:grid-cols-2">
            <KeyRow label="Claude · Anthropic (recommended for text)" hint="AI Director, weekly brief, title variants. Pick model + effort in the AI Models tab." field="anthropicKey" service="claude" settings={st} onSaved={setSt} />
            <KeyRow label="Meta Model API (Muse Spark & Muse Image)" hint="Text alternative to Claude, and Muse Image ($0.01) for keyframes. Choose in the AI Models tab." field="metaKey" service="meta" settings={st} onSaved={setSt} />
            <KeyRow label="kie.ai (recommended)" hint="One key for images, image-to-video, sound & music. Pick models in the AI Models tab." field="kieKey" service="kie" settings={st} onSaved={setSt} />
            <KeyRow label="Fallback: Gemini" hint="Used for text when no Claude key, or if Claude fails" field="geminiKey" service="llm" settings={st} onSaved={setSt} />
            <KeyRow label="Fallback: OpenAI" hint="Used if neither Claude nor Gemini is available" field="openaiKey" service="llm" settings={st} onSaved={setSt} />
            <KeyRow label="Fallback: fal.ai" hint="Used only when no kie.ai key is set · Flux + Kling image-to-video" field="falKey" service="fal" settings={st} onSaved={setSt} />
            <KeyRow label="Fallback: ElevenLabs" hint="SFX when no kie.ai key · whisper voice-over (always ElevenLabs)" field="elevenKey" service="eleven" settings={st} onSaved={setSt} />
            <KeyRow label="Backend Webhook" hint="n8n / FastAPI URL · receives job.done events" field="webhookUrl" service="webhook" settings={st} onSaved={setSt} />
          </div>
          <div className="grid gap-4 border-t border-white/5 p-5 md:grid-cols-3">
            {([["llmModel", "LLM model"], ["imageModel", "fal.ai image model"], ["videoModel", "fal.ai video model"]] as const).map(([k, l]) => (
              <label key={k} className="block"><span className="text-xs text-white/50">{l}</span>
                <input key={String(st?.[k])} defaultValue={(st?.[k] as string) || ""} onBlur={async (e) => setSt(await post<SettingsDTO>("/api/settings", { [k]: e.target.value }, "PUT"))} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 font-mono text-xs outline-none" /></label>
            ))}
          </div>
        </Card>
      ))}
      {tab === "YouTube Accounts" && <YouTubeAccounts channels={channels} st={st} setSt={setSt} isOwner={isOwner} />}
      {tab === "AI Models" && (RANK[role] >= 2 ? <AiModels canEdit={isOwner} /> : <Card className="p-8 text-center text-sm text-white/50">Editors and Owners can see the AI model setup.</Card>)}
      {tab === "Notifications" && <NotificationSettings isOwner={isOwner} />}
      {tab === "Team" && <Team isOwner={isOwner} />}
      {tab === "Billing & Usage" && <BillingPanel isOwner={isOwner} autoPlan={autoPlan} />}
    </div>
  );
}

function StorageStatus() {
  const [h, setH] = useState<{ kind: "local" | "s3"; ok: boolean; detail: string } | null>(null);
  useEffect(() => { api<{ kind: "local" | "s3"; ok: boolean; detail: string }>("/api/storage").then(setH).catch(() => {}); }, []);
  if (!h) return null;
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 p-5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-white">Video storage · {h.kind === "s3" ? "S3 / R2 bucket" : "Local disk"}</p>
        <p className="truncate font-mono text-xs text-white/45">{h.detail}</p>
        {h.kind === "local" && <p className="mt-1 text-xs text-white/40">Fine for one server. Set S3_BUCKET (+ S3_ENDPOINT for R2) in the server environment to share renders across machines.</p>}
      </div>
      <Badge tone={h.ok ? "green" : "rose"}>{h.ok ? "Reachable" : "Unreachable"}</Badge>
    </div>
  );
}

/** Disk usage of renders / work files / uploads, with one-click cleanups for each. */
function DiskUsage() {
  type Pile = { items: number; bytes: number };
  type D = { free: number; total: number; renders: number; work: number; uploads: number; cleanable: { days: number; videos: number; bytes: number }; cleanWork: Pile; cleanUploads: Pile };
  type T = "videos" | "work" | "uploads";
  const [d, setD] = useState<D | null>(null);
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState<T | "">("");
  const [msg, setMsg] = useState("");
  const load = (n = days) => api<D>(`/api/storage/disk?days=${n}`).then(setD).catch((e) => setMsg((e as Error).message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const g = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${(b / 1e6).toFixed(0)} MB`);
  if (!d) return msg ? <p className="border-b border-white/5 p-5 text-xs text-rose-300">{msg}</p> : null;
  const rows: { t: T; label: string; hint: string; n: number; bytes: number; ask: string }[] = [
    { t: "videos", label: "Videos already on YouTube", hint: "Local MP4 and Shorts files. The video stays on YouTube; title, link and thumbnail stay in the Queue.", n: d.cleanable.videos, bytes: d.cleanable.bytes,
      ask: `Delete the local MP4 files of ${d.cleanable.videos} video(s) that are already on YouTube? The videos stay on YouTube. This cannot be undone on this computer.` },
    { t: "work", label: "Cache (work files)", hint: "Keyframes, clips and sounds kept so Resume does not pay twice. Only for finished or deleted videos, and failed ones untouched for the days set above.", n: d.cleanWork.items, bytes: d.cleanWork.bytes,
      ask: `Delete the cache of ${d.cleanWork.items} video(s)? A failed video in this list can no longer be resumed for free: Resume would generate (and pay for) its parts again. This cannot be undone.` },
    { t: "uploads", label: "Unused uploads", hint: "Your uploaded clips, sounds and images that no queued or failed video and no channel logo uses, older than the days set above.", n: d.cleanUploads.items, bytes: d.cleanUploads.bytes,
      ask: `Delete ${d.cleanUploads.items} uploaded file(s) nothing uses right now? Duplicating an older video that used them will then use AI for those parts instead. This cannot be undone.` },
  ];
  const clean = async (r: (typeof rows)[number]) => {
    if (!r.n || !confirm(`${r.ask}\n\nFrees ${g(r.bytes)}.`)) return;
    setBusy(r.t); setMsg("");
    try { const x = await post<{ items: number; freed: number }>("/api/storage/disk", { target: r.t, days }); setMsg(`${r.label}: freed ${g(x.freed)} (${x.items} item${x.items === 1 ? "" : "s"}).`); load(); }
    catch (e) { setMsg((e as Error).message); } finally { setBusy(""); }
  };
  return (
    <div className="space-y-3 border-b border-white/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-white">Disk space</p>
        <span className={`font-mono text-xs ${d.free < 50e9 ? "text-amber-300" : "text-white/55"}`}>{g(d.free)} free of {g(d.total)}</span>
      </div>
      <div className="grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-lg bg-white/[.03] p-2.5"><p className="text-white/45">Rendered videos</p><p className="font-mono text-white">{g(d.renders)}</p></div>
        <div className="rounded-lg bg-white/[.03] p-2.5"><p className="text-white/45">Cache (for Resume)</p><p className="font-mono text-white">{g(d.work)}</p></div>
        <div className="rounded-lg bg-white/[.03] p-2.5"><p className="text-white/45">Your uploads</p><p className="font-mono text-white">{g(d.uploads)}</p></div>
      </div>
      <p className="text-xs text-white/55">Only clean up things older than <input type="number" min={0} max={365} value={days} onChange={(e) => { const n = Math.max(0, Number(e.target.value) || 0); setDays(n); load(n); }} className="w-12 rounded bg-black/30 px-1 text-center font-mono text-white outline-none" /> days (0 = everything that is safe to delete). Queued and rendering videos are never touched.</p>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.t} className="flex flex-col gap-2 rounded-lg border border-white/5 bg-white/[.02] p-3 text-xs sm:flex-row sm:items-center sm:justify-between">
            <span className="text-white/80">{r.label}: <b className="text-white">{r.n}</b> ({g(r.bytes)})<span className="mt-0.5 block text-[11px] text-white/45">{r.hint}</span></span>
            <button disabled={!!busy || !r.n} onClick={() => clean(r)} className="shrink-0 rounded-lg border border-white/10 px-3 py-1.5 text-white/80 hover:bg-white/5 disabled:opacity-40">{busy === r.t ? "Deleting…" : "Delete"}</button>
          </div>
        ))}
      </div>
      {msg && <p className="text-xs text-white/60">{msg}</p>}
    </div>
  );
}

function DangerZone() {
  type Plan = { deleteWorkspaces: { id: string; name: string; channels: number; jobs: number }[]; leaveWorkspaces: { id: string; name: string; role: string }[]; blockers: string[] };
  const [plan, setPlan] = useState<Plan | null>(null);
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(""); const [confirmText, setConfirmText] = useState("");
  const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const review = async () => { setErr(""); setOpen(true); try { setPlan(await api<Plan>("/api/account")); } catch (e) { setErr((e as Error).message); } };
  const del = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw, confirm: confirmText }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { window.location.href = "/"; return; }
    setErr(d.blockers ? d.blockers.join(" ") : d.error || "Failed"); setBusy(false);
  };
  return (
    <Card>
      <CardHead title="Your data" sub="Download everything AuraFlow stores about you, or delete your account" />
      <div className="flex flex-wrap gap-3 p-5">
        <a href="/api/account?export=1" className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/80 hover:bg-white/5">Export my data (JSON)</a>
        {!open && <button onClick={review} className="rounded-xl border border-rose-500/30 px-4 py-2 text-sm text-rose-300 hover:bg-rose-500/10">Delete my account…</button>}
      </div>
      {open && (
        <div className="mx-5 mb-5 space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/[.05] p-4 text-sm">
          {!plan && !err && <Loader2 className="h-4 w-4 animate-spin text-white/40" />}
          {plan && <>
            <p className="font-medium text-rose-200">This permanently deletes your account. It cannot be undone.</p>
            {plan.deleteWorkspaces.length > 0 && <div><p className="text-white/70">Deleted with everything in them (channels, videos, settings, connected YouTube tokens):</p><ul className="mt-1 space-y-0.5 text-white/60">{plan.deleteWorkspaces.map((w) => <li key={w.id}>• {w.name} ({w.channels} channels, {w.jobs} videos)</li>)}</ul></div>}
            {plan.leaveWorkspaces.length > 0 && <div><p className="text-white/70">You will leave (they keep running for the other members):</p><ul className="mt-1 space-y-0.5 text-white/60">{plan.leaveWorkspaces.map((w) => <li key={w.id}>• {w.name} ({w.role})</li>)}</ul></div>}
            {plan.blockers.length > 0 ? (
              <div className="rounded-lg bg-amber-500/10 p-3 text-amber-200"><p className="font-medium">Before you can delete:</p><ul className="mt-1 space-y-1">{plan.blockers.map((b) => <li key={b}>• {b}</li>)}</ul></div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                <input type="password" autoComplete="current-password" placeholder="Your password" value={pw} onChange={(e) => setPw(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 outline-none" />
                <input placeholder='Type DELETE' value={confirmText} onChange={(e) => setConfirmText(e.target.value)} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 font-mono outline-none" />
                <button disabled={busy || confirmText !== "DELETE" || !pw} onClick={del} className="flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2 font-medium text-white disabled:opacity-40">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Delete forever</button>
              </div>
            )}
          </>}
          {err && <p className="text-rose-300">{err}</p>}
          <button onClick={() => { setOpen(false); setPw(""); setConfirmText(""); setErr(""); }} className="text-xs text-white/50 hover:text-white">Cancel</button>
        </div>
      )}
    </Card>
  );
}
