"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Loader2, RefreshCw, X } from "lucide-react";
import { post } from "@/lib/api";

type Run = { state: "running" | "done" | "error"; step?: string; error?: string; at: number };
type Status = { supported: boolean; reason?: string; current: string; behind: number; commits: { text: string; at: string }[]; checkedAt: number; checkError?: string; run?: Run };

/** Plain fetch: while the server restarts, requests fail and that must not send the user to the login page. */
async function load(check = false): Promise<Status | null> {
  const r = await fetch(`/api/update${check ? "?check=1" : ""}`, { cache: "no-store" });
  return r.ok ? r.json() : null; // 403 = not the owner of this install: nothing is shown
}

function useUpdate() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const watching = useRef(false);
  const running = busy || s?.run?.state === "running";
  useEffect(() => { load().then(setS).catch(() => {}); const t = setInterval(() => { load().then((x) => x && setS(x)).catch(() => {}); }, 15 * 60e3); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!running) return;
    watching.current = true;
    const t = setInterval(async () => {
      try {
        const x = await load();
        if (!x) return;
        setS(x);
        if (x.run?.state === "done" && watching.current) window.location.reload();
        if (x.run?.state === "error") { setBusy(false); watching.current = false; }
      } catch { /* server is restarting */ }
    }, 3000);
    return () => clearInterval(t);
  }, [running]);
  const check = async () => { setErr(""); try { setS(await load(true)); } catch (e) { setErr((e as Error).message); } };
  const start = async () => {
    if (!confirm("Update AuraFlow now?\n\nThe app downloads and builds the new version, waits until no video is queued or rendering, then restarts. Your videos, settings and API keys stay.")) return;
    setErr("");
    try { await post("/api/update", {}); setBusy(true); } catch (e) { setErr((e as Error).message); }
  };
  return { s, running, err, check, start };
}

/** Slim bar at the top of the app: shown only when there is an update, one is running, or one failed. */
export function UpdateBanner() {
  const { s, running, err, start } = useUpdate();
  const [hidden, setHidden] = useState("");
  if (!s) return null;
  const key = s.run?.state === "error" ? `e${s.run.at}` : `u${s.commits[0]?.at}`;
  const failed = s.run?.state === "error" && Date.now() - s.run.at < 864e5 && s.behind > 0;
  if (!running && (!s.behind || hidden === key)) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 bg-white/[.04] px-4 py-2 text-xs md:px-6">
      {running ? <><Loader2 className="h-4 w-4 animate-spin text-white/60" /><span className="text-white/80">Updating: {s.run?.step || "starting"}. The page reloads by itself when it is done.</span></> : (
        <>
          <Download className="h-4 w-4 text-emerald-300" />
          <span className="min-w-0 flex-1 text-white/80">
            {failed ? <span className="text-rose-300">{s.run!.error}</span> : <>Update available: <b className="text-white">{s.behind}</b> change{s.behind === 1 ? "" : "s"}. Latest: {s.commits[0]?.text}</>}
            {!s.supported && <span className="block text-amber-300">{s.reason}</span>}
            {err && <span className="block text-rose-300">{err}</span>}
          </span>
          {s.supported && <button onClick={start} className="rounded-lg bg-white px-3 py-1.5 font-medium text-black hover:bg-white/90">{failed ? "Try again" : "Update now"}</button>}
          <button onClick={() => setHidden(key)} aria-label="Hide until the next change" className="rounded p-1 text-white/45 hover:text-white"><X className="h-4 w-4" /></button>
        </>
      )}
    </div>
  );
}

/** Version row for API & Settings → API Keys. */
export function UpdatePanel() {
  const { s, running, err, check, start } = useUpdate();
  const [checking, setChecking] = useState(false);
  if (!s) return null;
  return (
    <div className="space-y-3 border-b border-white/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-white">App version {s.current && <span className="font-mono text-xs text-white/45">{s.current}</span>}</p>
          <p className="text-xs text-white/45">{running ? `Updating: ${s.run?.step || "starting"}` : s.behind ? `${s.behind} change${s.behind === 1 ? "" : "s"} available` : s.checkError ? "Could not check" : s.supported ? "Up to date" : "Updates are not automatic here"} · checked {new Date(s.checkedAt).toLocaleString()}</p>
        </div>
        <div className="flex gap-2">
          <button disabled={checking || running} onClick={async () => { setChecking(true); await check(); setChecking(false); }} className="flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/80 hover:bg-white/5 disabled:opacity-40"><RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />Check for updates</button>
          {s.behind > 0 && s.supported && <button disabled={running} onClick={start} className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-white/90 disabled:opacity-40">{running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}Update now</button>}
        </div>
      </div>
      {s.behind > 0 && <ul className="list-disc space-y-0.5 pl-4 text-xs text-white/60">{s.commits.map((c, i) => <li key={i}>{c.text} <span className="text-white/35">{new Date(c.at).toLocaleDateString()}</span></li>)}</ul>}
      {!running && s.run?.state === "error" && s.behind > 0 && <p className="text-xs text-rose-300">{s.run.error}</p>}
      {(s.reason || s.checkError || err) && <p className="text-xs text-amber-300">{err || s.reason || s.checkError}</p>}
    </div>
  );
}
