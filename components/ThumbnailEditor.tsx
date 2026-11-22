"use client";
import { useRef, useState } from "react";
import { Loader2, Sparkles, Type, Upload as UploadIcon } from "lucide-react";
import { api, post } from "@/lib/api";

/**
 * Thumbnail of a finished video: preview plus three ways to change it. Each one also updates the video on YouTube
 * when it is already uploaded: new text on the same picture (free), a new AI picture (one kie.ai image), or your own image.
 */
export default function ThumbnailEditor({ jobId, src, version, onChanged, notify }: { jobId: string; src?: string; version: number; onChanged: () => void; notify?: (s: string) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "text" | "ai" | "own">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bust, setBust] = useState(version);
  const file = useRef<HTMLInputElement>(null);
  const run = async (kind: "text" | "ai" | "own", call: () => Promise<{ note?: string; youtube?: string; error?: string }>) => {
    setBusy(kind); setMsg(null);
    try {
      const r = await call();
      setBust(Date.now());
      setMsg(r.error ? { ok: false, text: `Saved (${r.note}), but YouTube: ${r.error}` } : { ok: true, text: `Thumbnail changed (${r.note}) · ${r.youtube}` });
      notify?.("🖼 Thumbnail changed"); onChanged();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    finally { setBusy(""); }
  };
  const btn = "flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-white/80 hover:bg-white/5 disabled:opacity-40";
  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/[.02] p-3">
      <p className="text-xs font-medium text-white/80">Thumbnail</p>
      {src ? <img src={`${src}?v=${bust}`} alt="Thumbnail" className="aspect-video w-full rounded-lg border border-white/10 object-cover" /> : <div className="flex aspect-video items-center justify-center rounded-lg bg-white/[.03] text-xs text-white/40">No thumbnail yet</div>}
      <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} placeholder="Big text (2-4 words), e.g. RAIN ON TIN ROOF. Empty = AI's hook" className="w-full rounded-lg border border-white/10 bg-white/[.03] px-3 py-2 text-xs text-white outline-none focus:border-indigo-500/50" />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button disabled={!!busy} onClick={() => run("text", () => post(`/api/jobs/${jobId}/thumbnail`, { mode: "text", text }))} className={btn} title="Put the text on the same picture again. Free.">{busy === "text" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Type className="h-3.5 w-3.5" />}Change text</button>
        <button disabled={!!busy} onClick={() => { if (confirm("Make a new AI picture for the thumbnail? It costs one kie.ai image (about $0.03 with Seedream).")) run("ai", () => post(`/api/jobs/${jobId}/thumbnail`, { mode: "ai", text })); }} className={btn} title="New AI picture + text (one kie.ai image)">{busy === "ai" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}New AI picture</button>
        <button disabled={!!busy} onClick={() => file.current?.click()} className={btn} title="Use your own image as it is (resized to 1280x720)">{busy === "own" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadIcon className="h-3.5 w-3.5" />}Upload own</button>
      </div>
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (f) run("own", () => api(`/api/jobs/${jobId}/thumbnail`, { method: "POST", body: f as unknown as string, headers: { "Content-Type": f.type || "image/jpeg" } }));
      }} />
      {msg && <p className={`rounded-lg p-2 text-[11px] ${msg.ok ? "bg-emerald-500/10 text-emerald-300" : "bg-amber-500/10 text-amber-200"}`}>{msg.text}</p>}
    </div>
  );
}
