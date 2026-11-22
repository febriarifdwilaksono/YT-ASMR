"use client";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Circle, Loader2, XCircle, RotateCcw, X, Ban, Square } from "lucide-react";
import { api, post } from "@/lib/api";
import ThumbnailEditor from "./ThumbnailEditor";

type Step = { name: string; state: "pending" | "running" | "done" | "error"; progress: number };
export type JobDetail = {
  id: string; status: "queued" | "running" | "done" | "error"; error?: string; steps: Step[]; logs: string[]; cost: number;
  createdAt: number; updatedAt: number; resumes?: number; niche: string;
  output?: { video?: string; youtubeId?: string; shorts?: string[]; thumbnail?: string; publishAt?: string; risk?: number };
  timing?: Record<string, { start?: number; end?: number }>;
  blueprint?: { youtube_seo_packaging?: { title?: string } };
};

/** "Step 2/5 · Keyframes & Video Clips 45%" for a job's current position. */
export function stepLabel(j: { status: string; steps: Step[] }) {
  if (j.status === "queued") return "Waiting in queue";
  const i = j.steps.findIndex((s) => s.state === "running" || s.state === "error");
  const k = i >= 0 ? i : j.steps.findIndex((s) => s.state !== "done");
  if (k < 0) return "Finishing";
  return `Step ${k + 1}/${j.steps.length} · ${j.steps[k].name} ${Math.round(j.steps[k].progress)}%`;
}
/** How long a step took (or has been running), e.g. "4m 12s". */
const dur = (t?: { start?: number; end?: number }) => { if (!t?.start) return ""; const s = Math.round(((t.end ?? Date.now()) - t.start) / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`; };
const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };

/** Side panel with live progress, step states, logs and resume for one job. Polls every 2 s while it is active. */
export default function JobMonitor({ jobId, onClose, notify }: { jobId: string; onClose: () => void; notify?: (s: string) => void }) {
  const [j, setJ] = useState<JobDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const load = () => api<JobDetail>(`/api/jobs/${jobId}`).then((d) => { setJ(d); setErr(null); }).catch((e) => setErr((e as Error).message));
  useEffect(() => {
    load();
    const t = setInterval(() => { load(); }, 2000);
    return () => clearInterval(t);
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [j?.logs.length]);

  const overall = j ? Math.round(j.steps.reduce((a, s) => a + s.progress, 0) / j.steps.length) : 0;
  const resume = async () => {
    try { await post(`/api/jobs/${jobId}/resume`, {}); notify?.("↻ Resuming from the failed step"); load(); }
    catch (e) { notify?.("❌ " + (e as Error).message); }
  };
  const cancel = async () => {
    if (!confirm("Remove this job from the queue? Nothing has been paid yet. You can put it back later with Resume.")) return;
    try { await post(`/api/jobs/${jobId}/cancel`, {}); notify?.("⏹ Removed from queue"); load(); }
    catch (e) { notify?.("❌ " + (e as Error).message); }
  };
  const stop = async () => {
    if (!confirm("Stop this job? Everything finished so far is kept and Resume continues from there.")) return;
    try { await post(`/api/jobs/${jobId}/stop`, {}); notify?.("⏹ Stopping at the next safe point…"); load(); }
    catch (e) { notify?.("❌ " + (e as Error).message); }
  };
  const stale = j?.status === "running" && Date.now() - j.updatedAt > 3 * 60e3;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <div className="flex h-full w-full max-w-xl flex-col border-l border-white/10 bg-[#0d0d14] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-white/5 p-5">
          <div className="min-w-0">
            <p className="font-mono text-[10px] text-white/40">{jobId}</p>
            <h3 className="mt-1 truncate text-base font-semibold text-white">{j?.blueprint?.youtube_seo_packaging?.title || j?.niche || "Loading…"}</h3>
            {j && <p className="mt-1 text-xs text-white/50">{j.status === "done" ? "Finished" : j.status === "error" ? "Failed" : stepLabel(j)} · updated {ago(j.updatedAt)} · est. ${j.cost.toFixed(2)}{j.resumes ? ` · resumed ${j.resumes}×` : ""}</p>}
          </div>
          <button onClick={onClose} title="Close" className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        {err && <p className="m-5 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{err}</p>}
        {j && (
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
            <div>
              <div className="mb-1 flex justify-between text-xs text-white/55"><span>Overall</span><span className="font-mono text-white">{overall}%</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-white/5"><div className={`h-full rounded-full ${j.status === "error" ? "bg-rose-500" : j.status === "done" ? "bg-emerald-400" : "bg-gradient-to-r from-indigo-500 to-violet-500"}`} style={{ width: `${overall}%` }} /></div>
            </div>
            <div className="space-y-2">
              {j.steps.map((s, i) => (
                <div key={i} className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${s.state === "running" ? "border-indigo-500/40 bg-indigo-500/5" : s.state === "error" ? "border-rose-500/40 bg-rose-500/5" : "border-white/5 bg-white/[.02]"}`}>
                  {s.state === "done" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : s.state === "running" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-300" /> : s.state === "error" ? <XCircle className="h-4 w-4 shrink-0 text-rose-400" /> : <Circle className="h-4 w-4 shrink-0 text-white/20" />}
                  <span className="font-mono text-[10px] text-white/40">STEP {i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-white/85">{s.name}</span>
                  <span className="font-mono text-[10px] text-white/35">{dur(j.timing?.[i])}</span>
                  <span className="font-mono text-[10px] text-white/50">{Math.round(s.progress)}%</span>
                </div>
              ))}
            </div>
            {j.status === "queued" && (
              <div className="flex flex-col gap-2 rounded-lg bg-indigo-500/10 p-3 text-xs text-indigo-200 sm:flex-row sm:items-center sm:justify-between">
                <p>Waiting in the queue. It starts automatically when the job before it finishes. Nothing is paid until it starts.</p>
                <button onClick={cancel} className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-medium text-white hover:bg-white/15"><Ban className="h-3.5 w-3.5" />Cancel</button>
              </div>
            )}
            {j.status === "running" && !stale && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[.03] p-3 text-xs text-white/60">
                <p>Running. You can stop it any time: finished parts are kept and Resume continues later without paying twice.</p>
                <button onClick={stop} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-medium text-white hover:bg-rose-500/30"><Square className="h-3.5 w-3.5" />Stop</button>
              </div>
            )}
            {(j.status === "error" || stale) && (
              <div className="flex flex-col gap-2 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
                <p>{j.error || "No progress for over 3 minutes: the worker probably stopped (server restart?)."}</p>
                <button onClick={resume} className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-medium text-white hover:bg-white/15"><RotateCcw className="h-3.5 w-3.5" />Resume</button>
              </div>
            )}
            {j.status === "done" && j.output?.video && (
              <div className="flex flex-wrap gap-2 text-xs">
                <a href={j.output.video} target="_blank" className="rounded-lg border border-white/10 px-3 py-2 text-white/75 hover:bg-white/5">Open video</a>
                {j.output.youtubeId && <a href={`https://studio.youtube.com/video/${j.output.youtubeId}/edit`} target="_blank" className="rounded-lg border border-white/10 px-3 py-2 text-white/75 hover:bg-white/5">YouTube Studio · {j.output.youtubeId}</a>}
                {j.output.shorts?.map((s, i) => <a key={s} href={s} target="_blank" className="rounded-lg border border-white/10 px-3 py-2 text-white/75 hover:bg-white/5">Short {i + 1}</a>)}
              </div>
            )}
            {j.status === "done" && <ThumbnailEditor jobId={jobId} src={j.output?.thumbnail} version={j.updatedAt} onChanged={load} notify={notify} />}
            <div className="flex min-h-[220px] flex-1 flex-col">
              <p className="mb-1 text-xs text-white/55">Live log</p>
              <div ref={logRef} className="min-h-0 flex-1 space-y-1 overflow-y-auto rounded-xl bg-black/50 p-3 font-mono text-[11px] text-emerald-300/80">
                {j.logs.length ? j.logs.map((l, i) => <p key={i} className={l.includes("✗") ? "text-rose-400" : l.includes("⚠") ? "text-amber-300" : ""}>{l}</p>) : <p className="text-white/40">No log lines yet.</p>}
                {(j.status === "running" || j.status === "queued") && <p className="animate-pulse text-white/40">▍</p>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
