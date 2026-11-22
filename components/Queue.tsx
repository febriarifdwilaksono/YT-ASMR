"use client";
import { useEffect, useState } from "react";
import { api, post } from "@/lib/api";
import { Eye, Pencil, Send, Trash2, RotateCcw, Activity, Ban, Loader2, Square, Upload as UploadIcon, Copy } from "lucide-react";
import { Card, Badge, Seg, statusTone } from "./ui";
import { type Channel } from "@/lib/data";
import JobMonitor, { stepLabel } from "./JobMonitor";
import { nextPrimeTime } from "@/lib/schedule";

type JobRow = {
  id: string; channelId: string; title?: string; niche: string; status: "queued" | "running" | "done" | "error"; cost: number; createdAt: number; updatedAt: number;
  options: { durationMin: number; shorts: boolean; publish: "schedule" | "draft" };
  output?: { video?: string; thumbnail?: string; shorts?: string[]; youtubeId?: string; risk?: number; privacy?: string; publishAt?: string; youtubeDeleted?: boolean };
  kieCreditsUsed?: number;
  steps: { name: string; state: "pending" | "running" | "done" | "error"; progress: number }[]; error?: string;
};
type Status = "Queued" | "Rendering" | "Stalled" | "Failed" | "Private Draft" | "Scheduled" | "Published" | "On YouTube" | "Saved locally" | "Deleted on YouTube";
const FILTERS = ["All", "In progress", "Failed", "Private Draft", "Scheduled", "Published", "Saved locally", "Deleted on YouTube"] as const;
const STALE_MS = 3 * 60e3; // no save for 3 min while "running" = the worker stopped (server restart)

/** What the user should read for a job, from its real server state. */
export function jobStatus(j: JobRow): Status {
  if (j.status === "queued") return "Queued";
  if (j.status === "running") return Date.now() - j.updatedAt > STALE_MS ? "Stalled" : "Rendering";
  if (j.status === "error") return "Failed";
  const o = j.output || {};
  if (!o.youtubeId) return "Saved locally";
  if (o.youtubeDeleted) return "Deleted on YouTube";
  if (o.privacy === "public") return "Published";
  if (o.publishAt) return new Date(o.publishAt).getTime() > Date.now() ? "Scheduled" : "Published";
  if (o.privacy === "private" || j.options.publish === "draft") return "Private Draft";
  return "On YouTube"; // uploaded before AuraFlow recorded the privacy state
}
const fmtDur = (min: number) => (min >= 60 ? `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}:00` : `00:${String(min).padStart(2, "0")}:00`);

export function Queue({ channels, notify }: { channels: Channel[]; notify: (s: string) => void }) {
  const [f, setF] = useState<(typeof FILTERS)[number]>("All");
  const [ch, setCh] = useState("all");
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [play, setPlay] = useState<string | null>(null);
  const [watching, setWatching] = useState<string | null>(null);
  const [pub, setPub] = useState<JobRow | null>(null);
  const [pubAt, setPubAt] = useState("");
  const [pubBusy, setPubBusy] = useState(false);
  const [meta, setMeta] = useState<{ id: string; title: string; description: string; tags: string; uploaded: boolean } | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaMsg, setMetaMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => api<JobRow[]>("/api/jobs").then((js) => { setJobs(js); setLoadErr(null); }).catch((e) => setLoadErr((e as Error).message));
  useEffect(() => { load(); const t = setInterval(load, 3000); return () => clearInterval(t); }, []);
  // statuses changed in YouTube Studio (schedule moved, published, deleted) show up here too
  useEffect(() => { const sync = () => post("/api/youtube/sync-status", {}).then(load).catch(() => {}); sync(); const t = setInterval(sync, 5 * 60e3); return () => clearInterval(t); }, []);

  const act = async (label: string, fn: () => Promise<unknown>) => {
    try { await fn(); notify(label); load(); } catch (e) { notify("❌ " + (e as Error).message); }
  };
  const openMeta = async (r: JobRow) => {
    setMetaMsg(null);
    try {
      const j = await api<{ blueprint?: { youtube_seo_packaging?: { title?: string; description?: string; tags?: string[] } }; seoOverride?: { title: string; description: string; tags: string[] }; output?: { youtubeId?: string } }>(`/api/jobs/${r.id}`);
      const seo = j.seoOverride || j.blueprint?.youtube_seo_packaging || {};
      setMeta({ id: r.id, title: seo.title || r.title || r.niche, description: seo.description || "", tags: (seo.tags || []).join(", "), uploaded: !!j.output?.youtubeId });
    } catch (e) { notify("❌ " + (e as Error).message); }
  };
  const saveMeta = async () => {
    if (!meta) return;
    setMetaBusy(true); setMetaMsg(null);
    try {
      const r = await post<{ youtube?: string; error?: string }>(`/api/jobs/${meta.id}`, { title: meta.title, description: meta.description, tags: meta.tags.split(",").map((t) => t.trim()).filter(Boolean) }, "PATCH");
      setMetaMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: `Saved · ${r.youtube}` }); load();
    } catch (e) { setMetaMsg({ ok: false, text: (e as Error).message }); }
    finally { setMetaBusy(false); }
  };
  const publish = async (mode: "now" | "prime" | "at" | "private") => {
    if (!pub) return;
    if (mode === "now" && !confirm("Make this video PUBLIC on YouTube right now?")) return;
    setPubBusy(true);
    try {
      const r = await post<{ privacy: string; publishAt?: string }>(`/api/jobs/${pub.id}/publish`, { mode, at: mode === "at" ? new Date(pubAt).toISOString() : undefined });
      notify(r.publishAt ? `📅 Scheduled for ${new Date(r.publishAt).toLocaleString()}` : r.privacy === "public" ? "🚀 Published on YouTube" : "🔒 Private draft again");
      setPub(null); load();
    } catch (e) { notify("❌ " + (e as Error).message); }
    finally { setPubBusy(false); }
  };

  const rows = jobs.map((j) => ({ j, s: jobStatus(j) }));
  const order = jobs.filter((j) => j.status === "queued").sort((a, b) => a.createdAt - b.createdAt).map((j) => j.id);
  const list = rows.filter(({ j, s }) => (ch === "all" || j.channelId === ch) && (f === "All" || (f === "In progress" ? ["Queued", "Rendering", "Stalled"].includes(s) : f === "Published" ? s === "Published" || s === "On YouTube" : s === f)));
  const detail = (j: JobRow, s: Status) => {
    if (s === "Queued") return `Queue #${order.indexOf(j.id) + 1} · starts automatically`;
    if (s === "Rendering") return `${Math.round(j.steps.reduce((a, x) => a + x.progress, 0) / j.steps.length)}% · ${stepLabel(j)}`;
    if (s === "Stalled") return "worker stopped (server restart?) · press Resume";
    if (s === "Failed") { const st = j.steps.find((x) => x.state === "error"); return `${st ? st.name + ": " : ""}${(j.error || "").slice(0, 70)}`; }
    if (s === "Scheduled") return `goes public ${new Date(j.output!.publishAt!).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
    if (s === "Saved locally") return "not uploaded · press Upload";
    if (s === "Deleted on YouTube") return `youtu.be/${j.output?.youtubeId} was removed on YouTube · Upload sends it again`;
    return `youtu.be/${j.output?.youtubeId}`;
  };
  const btn = "rounded-lg p-1.5 text-white/50 hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-30";

  /** Row actions, shared by the table (wide screens) and the cards (phones). */
  const actions = (j: JobRow, s: Status) => {
    const title = j.title || j.niche;
    const live = s === "Rendering";
    return (<>
      <button title="Live status, steps and log" onClick={() => setWatching(j.id)} className={`${btn} hover:text-indigo-300`}><Activity className="h-4 w-4" /></button>
      <button title="Preview the rendered video" disabled={!j.output?.video} onClick={() => setPlay(j.output!.video!)} className={`${btn} hover:text-white`}><Eye className="h-4 w-4" /></button>
      {(s === "Failed" || s === "Stalled") && <button title="Resume from the failed step (finished files are reused, nothing is paid twice)" onClick={() => act("↻ Resuming: " + title.slice(0, 40), () => post(`/api/jobs/${j.id}/resume`, {}))} className={`${btn} hover:text-indigo-300`}><RotateCcw className="h-4 w-4" /></button>}
      {(s === "Saved locally" || s === "Deleted on YouTube") && <button title="Upload to YouTube (reuses the rendered file when it is still there)" onClick={() => { if (confirm("Upload this video to YouTube now? If the rendered file is still on this computer it is reused. If it was deleted, the video has to be rendered again, and AI parts whose files were already cleaned up are generated (and paid) again.")) act("⬆ Uploading: " + title.slice(0, 40), () => post(`/api/jobs/${j.id}/resume`, {})); }} className={`${btn} hover:text-indigo-300`}><UploadIcon className="h-4 w-4" /></button>}
      {s === "Queued" && <button title="Cancel: remove from the queue before it starts (nothing paid yet; can be resumed later)" onClick={() => { if (confirm("Remove this job from the queue? Nothing has been paid yet. You can put it back later with Resume.")) act("⏹ Removed from queue", () => post(`/api/jobs/${j.id}/cancel`, {})); }} className={`${btn} hover:text-rose-400`}><Ban className="h-4 w-4" /></button>}
      {live && <button title="Stop: halt this job at the next safe point. Finished parts are kept, Resume continues later." onClick={() => { if (confirm("Stop this job? Everything finished so far is kept and Resume continues from there.")) act("⏹ Stopping…", () => post(`/api/jobs/${j.id}/stop`, {})); }} className={`${btn} hover:text-rose-400`}><Square className="h-4 w-4" /></button>}
      <button title="Edit title, description and tags" onClick={() => openMeta(j)} className={`${btn} hover:text-white`}><Pencil className="h-4 w-4" /></button>
      <button title={j.output?.youtubeId ? "Publish now, schedule or make private" : "Available after the video is on YouTube"} disabled={!j.output?.youtubeId} onClick={() => { setPub(j); setPubAt(""); }} className={`${btn} hover:text-emerald-400`}><Send className="h-4 w-4" /></button>
      <button title="Make another video like this (same settings, fresh concept)" onClick={() => act("➕ New video like this added to the queue", async () => {
      // fresh concept for the same niche so the new video is not a copy (falls back to the original concept)
      const c = await post<{ concept?: string }>("/api/concept", { niche: j.niche, channelId: j.channelId }).catch(() => null);
      return post(`/api/jobs/${j.id}/duplicate`, { prompt: c?.concept });
      })} className={`${btn} hover:text-indigo-300`}><Copy className="h-4 w-4" /></button>
      <button title={live ? "Stop the job first" : "Delete from the list (the rendered file and the YouTube video are kept)"} disabled={live} onClick={() => { if (confirm(`Delete "${title.slice(0, 60)}" from the list? Its working files are removed and it cannot be resumed. The rendered video and anything on YouTube are kept.`)) act("🗑 Deleted: " + title.slice(0, 40), () => post(`/api/jobs/${j.id}`, {}, "DELETE")); }} className={`${btn} hover:text-rose-400`}><Trash2 className="h-4 w-4" /></button>
    </>);
  };
  /** Real kie.ai spend (measured from the credit balance) when known, otherwise the estimate. */
  const costText = (j: JobRow) => (j.kieCreditsUsed != null ? <span title="Real kie.ai spend, measured from your credit balance (AI Director cost not included)">${(j.kieCreditsUsed / 200).toFixed(2)}</span> : <span title="Estimate (sound generations may not be included)">~${j.cost.toFixed(2)}</span>);

  return (
    <Card>
      <div className="flex flex-col gap-3 p-5 md:flex-row md:items-center md:justify-between">
        <div className="max-w-full overflow-x-auto"><Seg opts={[...FILTERS]} v={f} set={setF} /></div>
        <select value={ch} onChange={(e) => setCh(e.target.value)} className="rounded-xl border border-white/10 bg-card px-3 py-2 text-sm outline-none">
          <option value="all">All channels</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {loadErr && <p className="mx-5 mb-3 rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">Can&apos;t reach the server: {loadErr}. The list below may be out of date.</p>}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[860px] text-sm">
          <thead><tr className="border-y border-white/5 text-left text-[11px] uppercase tracking-wider text-white/35"><th className="px-5 py-2.5 font-medium">Video</th><th className="font-medium">Channel</th><th className="font-medium">Length</th><th className="font-medium">Cost</th><th className="font-medium">Status</th><th className="px-5 text-right font-medium">Actions</th></tr></thead>
          <tbody>
            {list.map(({ j, s }) => {
              const c = channels.find((x) => x.id === j.channelId);
              const title = j.title || j.niche;
              const live = s === "Rendering";
              return (
                <tr key={j.id} className="border-b border-white/5 hover:bg-white/[.02]">
                  <td className="px-5 py-3"><div className="flex items-center gap-3">
                    <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-indigo-700 to-slate-900">{j.output?.thumbnail && <img src={`${j.output.thumbnail}?v=${j.status === "done" ? j.updatedAt : 0}`} alt="" className="h-full w-full object-cover" />}</div>
                    <button onClick={() => setWatching(j.id)} title="Open live status, steps and log" className="line-clamp-2 max-w-xs text-left text-white/90 hover:text-indigo-200">{title}</button>
                  </div></td>
                  <td><p className="text-white/80">{c?.name ?? "—"}</p><p className="text-[11px] text-white/40">{j.niche}</p></td>
                  <td className="font-mono text-white/70">{fmtDur(j.options.durationMin)}</td>
                  <td className="font-mono text-xs text-white/60">{costText(j)}</td>
                  <td><Badge tone={statusTone(s === "Stalled" ? "Failed" : s === "Saved locally" ? "Private Draft" : s === "On YouTube" ? "Published" : s)}>{s}</Badge>
                    {j.output?.risk !== undefined && j.output.risk >= 30 && <span className="ml-1 text-[10px] text-amber-300" title="Reused-content risk from the originality check: review before publishing">risk {j.output.risk}%</span>}
                    <p className="mt-1 max-w-[260px] truncate font-mono text-[10px] text-white/40" title={j.error || ""}>{detail(j, s)}</p></td>
                  <td className="px-5"><div className="flex justify-end gap-1">
                    {actions(j, s)}
                  </div></td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-white/40">{jobs.length ? "No videos match this filter." : "No videos yet. Create one in Studio."}</td></tr>}
          </tbody>
        </table>
      </div>
      {/* phones: one card per video, actions always visible */}
      <div className="space-y-3 px-4 pb-4 md:hidden">
        {list.map(({ j, s }) => (
          <div key={j.id} className="rounded-xl border border-white/10 bg-white/[.02] p-3">
            <button onClick={() => setWatching(j.id)} className="flex w-full items-center gap-3 text-left">
              <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-indigo-700 to-slate-900">{j.output?.thumbnail && <img src={`${j.output.thumbnail}?v=${j.status === "done" ? j.updatedAt : 0}`} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm text-white/90">{j.title || j.niche}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2"><Badge tone={statusTone(s === "Stalled" ? "Failed" : s === "Saved locally" ? "Private Draft" : s === "On YouTube" ? "Published" : s)}>{s}</Badge><span className="font-mono text-[10px] text-white/45">{fmtDur(j.options.durationMin)} · {costText(j)}</span></div>
              </div>
            </button>
            <p className="mt-2 truncate font-mono text-[10px] text-white/40" title={j.error || ""}>{detail(j, s)}</p>
            <div className="mt-2 flex flex-wrap gap-1 border-t border-white/5 pt-2">{actions(j, s)}</div>
          </div>
        ))}
        {list.length === 0 && <p className="p-6 text-center text-sm text-white/40">{jobs.length ? "No videos match this filter." : "No videos yet. Create one in Studio."}</p>}
      </div>
      {watching && <JobMonitor jobId={watching} onClose={() => setWatching(null)} notify={notify} />}
      {pub && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => !pubBusy && setPub(null)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-white/10 bg-[#0d0d14] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-white">Publish on YouTube</h3>
            <p className="line-clamp-2 text-xs text-white/55">{pub.title || pub.niche} · now: <b className="text-white/80">{jobStatus(pub)}</b>{pub.output?.risk !== undefined && pub.output.risk >= 30 ? ` · reused-content risk ${pub.output.risk}%: watch it first` : ""}</p>
            <button disabled={pubBusy} onClick={() => publish("now")} className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50">Publish now (public)</button>
            <button disabled={pubBusy} onClick={() => publish("prime")} className="w-full rounded-xl border border-white/10 px-4 py-2.5 text-sm text-white/85 hover:bg-white/5 disabled:opacity-50">Schedule prime time · {nextPrimeTime().toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" })}</button>
            <div className="flex gap-2">
              <input type="datetime-local" value={pubAt} onChange={(e) => setPubAt(e.target.value)} className="flex-1 rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm text-white outline-none [color-scheme:dark]" />
              <button disabled={pubBusy || !pubAt} onClick={() => publish("at")} className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/85 hover:bg-white/5 disabled:opacity-40">Schedule</button>
            </div>
            <button disabled={pubBusy} onClick={() => publish("private")} className="w-full rounded-xl px-4 py-2 text-xs text-white/55 hover:bg-white/5 disabled:opacity-50">Make private (cancel schedule)</button>
            {pubBusy && <p className="flex items-center gap-2 text-xs text-white/50"><Loader2 className="h-3.5 w-3.5 animate-spin" />Talking to YouTube…</p>}
          </div>
        </div>
      )}
      {meta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => !metaBusy && setMeta(null)}>
          <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#0d0d14] p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Edit metadata</h3>
              <span className="text-[11px] text-white/45">{meta.uploaded ? "Also updates the video on YouTube" : "Used when the video is uploaded"}</span>
            </div>
            <label className="block text-xs text-white/55">Title <span className="text-white/35">({meta.title.length}/100)</span>
              <input value={meta.title} maxLength={100} onChange={(e) => setMeta({ ...meta, title: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50" />
            </label>
            <label className="mt-3 block text-xs text-white/55">Description <span className="text-white/35">({meta.description.length}/5000)</span>
              <textarea value={meta.description} maxLength={5000} rows={9} onChange={(e) => setMeta({ ...meta, description: e.target.value })} className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 font-mono text-xs leading-relaxed text-white/90 outline-none focus:border-indigo-500/50" />
            </label>
            <label className="mt-3 block text-xs text-white/55">Tags <span className="text-white/35">(comma separated, max 500 characters in total)</span>
              <input value={meta.tags} onChange={(e) => setMeta({ ...meta, tags: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-white/[.03] px-3 py-2 text-sm text-white outline-none focus:border-indigo-500/50" />
            </label>
            {metaMsg && <p className={`mt-3 rounded-lg p-2.5 text-xs ${metaMsg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-200"}`}>{metaMsg.text}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setMeta(null)} disabled={metaBusy} className="rounded-xl border border-white/10 px-4 py-2 text-sm text-white/70 hover:bg-white/5">Close</button>
              <button onClick={saveMeta} disabled={metaBusy || !meta.title.trim()} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">{metaBusy && <Loader2 className="h-4 w-4 animate-spin" />}Save</button>
            </div>
          </div>
        </div>
      )}
      {play && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6" onClick={() => setPlay(null)}><video src={play} controls autoPlay className="max-h-full max-w-5xl rounded-xl" onClick={(e) => e.stopPropagation()} /></div>}
    </Card>
  );
}
