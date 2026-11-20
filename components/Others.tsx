"use client";
import { useEffect, useState } from "react";
import { api, post } from "@/lib/api";
import { Eye, Pencil, Send, Trash2, Link2, KeyRound, CheckCircle2, Loader2, Youtube, Users, ShieldCheck, Clock, Image as ImageIcon, Type, TrendingUp, Flame } from "lucide-react";
import { Card, CardHead, Badge, Bar, Seg, Toggle, statusTone } from "./ui";
import { QUEUE, type Channel } from "@/lib/data";
import NicheSelect from "./NicheSelect";
import { InsightsBoard, type Insight } from "./Insights";
import { NotificationSettings } from "./Notifications";
import { BillingPanel } from "./Billing";
import AiModels from "./AiModels";

/* ---------------- QUEUE ---------------- */
export function Queue({ channels, notify }: { channels: Channel[]; notify: (s: string) => void }) {
  const [f, setF] = useState<"All" | "Scheduled" | "Rendering" | "Private Draft" | "Published">("All");
  const [ch, setCh] = useState("all");
  type Row = { id: string; ch: string; title: string; dur: string; status: string; when: string; shorts: boolean; grad: string; video?: string; thumb?: string };
  const [rows, setRows] = useState<Row[]>([...QUEUE]);
  const [play, setPlay] = useState<string | null>(null);
  useEffect(() => {
    const load = () => api<{ id: string; channelId: string; title?: string; niche: string; status: string; options: { durationMin: number; shorts: boolean }; output?: { video?: string; thumbnail?: string; youtubeId?: string }; steps: { progress: number }[]; error?: string }[]>("/api/jobs").then((jobs) => {
      const real: Row[] = jobs.map((j) => ({
        id: j.id, ch: j.channelId, title: j.title || j.niche, dur: j.options.durationMin === 60 ? "01:00:00" : "02:00:00", shorts: j.options.shorts, grad: "from-indigo-700 to-slate-900",
        status: j.status === "done" ? (j.output?.youtubeId ? "Scheduled" : "Private Draft") : j.status === "error" ? "Failed" : "Rendering",
        when: j.status === "error" ? (j.error || "").slice(0, 40) : j.status === "done" ? (j.output?.youtubeId ? "youtu.be/" + j.output.youtubeId : "Local render") : Math.round(j.steps.reduce((a, s) => a + s.progress, 0) / j.steps.length) + "%",
        video: j.output?.video, thumb: j.output?.thumbnail,
      }));
      setRows((prev) => [...real, ...prev.filter((r) => !r.id.startsWith("job_") && !real.some((x) => x.id === r.id))]);
    }).catch(() => {});
    load(); const t = setInterval(load, 3000); return () => clearInterval(t);
  }, []);
  const list = rows.filter((r) => (f === "All" || r.status === f) && (ch === "all" || r.ch === ch));
  return (
    <Card>
      <div className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
        <Seg opts={["All", "Scheduled", "Rendering", "Private Draft", "Published"]} v={f} set={setF} />
        <select value={ch} onChange={(e) => setCh(e.target.value)} className="rounded-xl border border-white/10 bg-card px-3 py-2 text-sm outline-none">
          <option value="all">All channels</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead><tr className="border-y border-white/5 text-left text-[11px] uppercase tracking-wider text-white/35"><th className="px-5 py-2.5 font-medium">Video</th><th className="font-medium">Channel</th><th className="font-medium">Duration</th><th className="font-medium">Shorts</th><th className="font-medium">Status</th><th className="px-5 text-right font-medium">Actions</th></tr></thead>
          <tbody>
            {list.map((r) => {
              const c = channels.find((x) => x.id === r.ch);
              return (
                <tr key={r.id} className="border-b border-white/5 hover:bg-white/[.02]">
                  <td className="px-5 py-3"><div className="flex items-center gap-3"><div className={`relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br ${r.grad}`}>{r.thumb && <img src={r.thumb} alt="" className="h-full w-full object-cover" />}</div><span className="line-clamp-2 max-w-xs text-white/90">{r.title}</span></div></td>
                  <td><p className="text-white/80">{c?.name}</p><p className="text-[11px] text-white/40">{c?.niche}</p></td>
                  <td className="font-mono text-white/70">{r.dur}</td>
                  <td>{r.shorts ? <Badge tone="sky"><Link2 className="h-3 w-3" />Linked</Badge> : <span className="text-white/30">—</span>}</td>
                  <td><Badge tone={statusTone(r.status)}>{r.status}</Badge><p className="mt-1 font-mono text-[10px] text-white/40">{r.when}</p></td>
                  <td className="px-5"><div className="flex justify-end gap-1">
                    <button title="Preview" disabled={!r.video} onClick={() => setPlay(r.video!)} className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white disabled:opacity-30"><Eye className="h-4 w-4" /></button>
                    <button title="Edit metadata" className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white"><Pencil className="h-4 w-4" /></button>
                    <button title="Publish now" onClick={() => { setRows(rows.map((x) => x.id === r.id ? { ...x, status: "Published", when: "Just now" } : x)); notify("🚀 Published: " + r.title.slice(0, 40) + "…"); }} className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-emerald-400"><Send className="h-4 w-4" /></button>
                    <button title="Delete" onClick={() => setRows(rows.filter((x) => x.id !== r.id))} className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-rose-400"><Trash2 className="h-4 w-4" /></button>
                  </div></td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-white/40">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {play && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => setPlay(null)}><video src={play} controls autoPlay className="max-h-full max-w-5xl rounded-xl" onClick={(e) => e.stopPropagation()} /></div>}
    </Card>
  );
}

/* ---------------- GROWTH LAB ---------------- */
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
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
            <div className="flex items-end gap-2"><span className="font-mono text-4xl font-semibold text-white">{100 - channel.risk}</span><span className="pb-1 text-sm text-white/45">/ 100 originality</span></div>
            {[["Scene diversity", 88], ["Audio layer variance", 76], ["Title/thumbnail uniqueness", 92], ["Human-curated elements", 54]].map(([l, v]) => (
              <div key={l as string}><div className="mb-1 flex justify-between text-xs"><span className="text-white/55">{l}</span><span className="font-mono text-white/70">{v}%</span></div><Bar v={v as number} tone={(v as number) < 60 ? "from-amber-400 to-orange-500" : "from-emerald-400 to-teal-500"} /></div>
            ))}
            <p className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-300">Tip: add a custom intro, voice-over chapter or channel-specific branding to raise “human-curated”.</p>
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
          <CardHead title="Thumbnail A/B Test" sub="YouTube Test & Compare · running 3 days" right={<ImageIcon className="h-4 w-4 text-white/40" />} />
          <div className="space-y-3 p-5">
            {[["A · Warm window", "from-orange-600 to-slate-900", 41.2], ["B · Cold blue storm", "from-sky-700 to-slate-950", 34.5], ["C · Close-up drops", "from-indigo-700 to-black", 24.3]].map(([l, g, v], i) => (
              <div key={l as string} className="flex items-center gap-3">
                <div className={`aspect-video w-20 shrink-0 rounded-lg bg-gradient-to-br ${g}`} />
                <div className="flex-1"><div className="mb-1 flex justify-between text-xs"><span className="text-white/75">{l}</span><span className="font-mono text-white/60">{v}%</span></div><Bar v={(v as number) * 2} tone={i === 0 ? "from-emerald-400 to-teal-500" : undefined} /></div>
              </div>
            ))}
            <p className="text-xs text-white/40">Watch-time share. Winner auto-applied after 14 days.</p>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHead title="Best Upload Window" sub={`Audience activity heatmap · ${channel.language} market (EST)`} right={<Clock className="h-4 w-4 text-white/40" />} />
          <div className="overflow-x-auto p-5">
            <div className="min-w-[560px] space-y-1">
              {DAYS.map((d, di) => (
                <div key={d} className="flex items-center gap-1">
                  <span className="w-8 text-[10px] text-white/40">{d}</span>
                  {Array.from({ length: 24 }).map((_, h) => {
                    const v = Math.max(0.05, Math.exp(-((h - 21.5) ** 2) / 10) + (di >= 5 ? 0.15 : 0) + Math.exp(-((h - 13) ** 2) / 8) * 0.3);
                    return <div key={h} title={`${d} ${h}:00`} className="h-5 flex-1 rounded-sm bg-indigo-500" style={{ opacity: Math.min(1, v) }} />;
                  })}
                </div>
              ))}
              <div className="flex justify-between pl-9 font-mono text-[9px] text-white/30"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>
            </div>
            <p className="mt-3 text-xs text-white/50">Recommended: publish <span className="text-white">19:00–20:00 EST</span> so the video is indexed before peak sleep-time (21:00–23:00).</p>
          </div>
        </Card>
        <Card>
          <CardHead title="Trending in Your Category" sub="Rising searches · last 7 days" right={<Flame className="h-4 w-4 text-orange-400" />} />
          <ul className="space-y-2 p-5">
            {[["Rain on Car Roof ASMR", "+240%"], ["Train Sleeper Cabin Ambience", "+120%"], ["Japanese Onsen Ambience", "+86%"], ["Hail Hitting Window", "+64%"], ["Brown Noise and Pink Noise", "+41%"]].map(([t, v]) => (
              <li key={t} className="flex items-center justify-between rounded-lg bg-white/[.02] px-3 py-2 text-sm"><span className="text-white/80">{t}</span><span className="flex items-center gap-1 font-mono text-xs text-emerald-400"><TrendingUp className="h-3 w-3" />{v}</span></li>
            ))}
          </ul>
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
  const test = async () => { setState("testing"); await save(); const r = await post<{ ok: boolean }>("/api/settings/test", { service }); setState(r.ok ? "ok" : "fail"); };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><p className="text-sm font-medium text-white">{label}</p>
        {state === "ok" ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" />Connected</Badge> : state === "fail" ? <Badge tone="rose">Failed</Badge> : saved ? <Badge>Saved</Badge> : <Badge tone="amber">Not set · offline fallback</Badge>}</div>
      <p className="text-xs text-white/40">{hint}</p>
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
  const c = channel as Channel & { brandGuide?: string; autopilot?: boolean; requireReview?: boolean };
  const [f, setF] = useState({ niche: c.niche, language: c.language, persona: c.persona, cadence: c.cadence, brandGuide: c.brandGuide ?? "Moody cinematic, warm amber interior vs cold blue exterior, no faces, logo bottom-right at 8% opacity.", autopilot: c.autopilot ?? true, requireReview: c.requireReview ?? c.risk > 20 });
  const [saved, setSaved] = useState(false);
  const save = async () => { await post(`/api/channels/${c.id}`, f, "PATCH"); setSaved(true); setTimeout(() => setSaved(false), 1500); };
  return (
    <Card>
      <CardHead title={`Treatment · ${c.name}`} sub="Settings that apply only to this channel project (fed to the AI Director)" right={canEdit ? <button onClick={save} className="rounded-xl bg-indigo-500 px-3 py-1.5 text-xs">{saved ? "Saved ✓" : "Save changes"}</button> : <Badge>Read-only</Badge>} />
      <div className="grid gap-5 p-5 md:grid-cols-2">
        <div><span className="text-xs text-white/50">Niche</span><div className="mt-1"><NicheSelect value={f.niche} onChange={(niche) => setF({ ...f, niche })} /></div></div>
        {([["language", "Target market"], ["persona", "Voice persona"], ["cadence", "Upload cadence"]] as const).map(([k, l]) => (
          <label key={k} className="block"><span className="text-xs text-white/50">{l}</span><input disabled={!canEdit} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500/50" /></label>
        ))}
        <label className="block md:col-span-2"><span className="text-xs text-white/50">Brand & style guide</span><textarea disabled={!canEdit} rows={3} value={f.brandGuide} onChange={(e) => setF({ ...f, brandGuide: e.target.value })} className="mt-1 w-full resize-none rounded-xl border border-white/10 bg-white/[.03] p-3 text-sm outline-none" /></label>
        {([["autopilot", "Full autopilot (generate + publish)"], ["requireReview", "Require human review before publish"]] as const).map(([k, l]) => (
          <div key={k} className="flex items-center justify-between rounded-xl border border-white/5 bg-white/[.02] px-4 py-3"><span className="text-sm text-white/80">{l}</span><Toggle on={f[k]} set={(b) => canEdit && setF({ ...f, [k]: b })} /></div>
        ))}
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
      <div className="flex flex-wrap items-center gap-3"><Seg opts={[...tabs]} v={tab} set={setTab} /><Badge tone="indigo">Your role: {role}</Badge></div>
      {tab === "Channel Treatment" && (channel ? <Treatment key={channel.id} channel={channel} canEdit={RANK[role] >= 2} /> : <Card className="p-8 text-center text-sm text-white/50">Create a channel project first.</Card>)}
      {tab === "API Keys" && (!isOwner ? <Card className="p-8 text-center text-sm text-white/50">Only workspace Owners can view or change API keys.</Card> : (
        <Card>
          <StorageStatus />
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
