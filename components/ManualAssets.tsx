"use client";
import { useRef, useState } from "react";
import { Upload as UploadIcon, X, Film, Music, Sparkles, Loader2 } from "lucide-react";
import { Card, CardHead, Toggle } from "./ui";
import { uploadFile, uploadUrl, type Upload } from "@/lib/api";

export type Layer = Upload & { db: number };
export type ManualState = { scenes: Record<number, Upload>; beds: Layer[]; triggers: Layer[]; aiBeds: boolean; aiTriggers: boolean };
export const emptyManual = (): ManualState => ({ scenes: {}, beds: [], triggers: [], aiBeds: false, aiTriggers: false });

/** What the job API expects (ids only). Undefined when nothing was uploaded, so the job runs fully automatic. */
export function manualPayload(m: ManualState, scenes: number) {
  const sc = Object.fromEntries(Object.entries(m.scenes).filter(([k]) => Number(k) < scenes).map(([k, u]) => [k, u.id]));
  if (!Object.keys(sc).length && !m.beds.length && !m.triggers.length) return undefined;
  return {
    scenes: sc,
    beds: m.beds.map((b) => ({ id: b.id, db: b.db })), triggers: m.triggers.map((t) => ({ id: t.id, db: t.db })),
    aiBeds: m.beds.length ? m.aiBeds : true, aiTriggers: m.triggers.length ? m.aiTriggers : true,
  };
}

const fmt = (n: number) => (n > 1024 ** 3 ? (n / 1024 ** 3).toFixed(1) + " GB" : (n / 1024 ** 2).toFixed(1) + " MB");

/** Pick file(s), upload them one by one with progress, then hand back all stored uploads at once
 *  (one state update, so picking several audio files keeps every one of them). */
export function Picker({ accept, label, onDone, multiple }: { accept: string; label: string; onDone: (u: Upload[]) => void; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pick = async (files: FileList | null) => {
    setErr(null);
    const done: Upload[] = [];
    for (const f of Array.from(files || [])) {
      setPct(0);
      try { done.push(await uploadFile(f, setPct)); } catch (e) { setErr(`${f.name}: ${(e as Error).message}`); }
    }
    if (done.length) onDone(done);
    setPct(null);
    if (ref.current) ref.current.value = "";
  };
  return (
    <div>
      <input ref={ref} type="file" accept={accept} multiple={multiple} hidden onChange={(e) => pick(e.target.files)} />
      <button type="button" disabled={pct !== null} onClick={() => ref.current?.click()}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-white/15 px-3 py-2 text-xs text-white/60 hover:border-indigo-400/50 hover:text-white disabled:opacity-60">
        {pct !== null ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />Uploading {pct}%</> : <><UploadIcon className="h-3.5 w-3.5" />{label}</>}
      </button>
      {err && <p className="mt-1 text-[10px] text-rose-300">{err}</p>}
    </div>
  );
}

/** set takes an updater, so two uploads finishing close together never drop each other. */
function LayerList({ title, hint, desc, items, set, def, ai, setAi }: { title: string; hint: string; desc: string; items: Layer[]; set: (f: (l: Layer[]) => Layer[]) => void; def: number; ai: boolean; setAi: (b: boolean) => void }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[.02] p-3">
      <div className="flex items-center justify-between"><span className="text-xs font-medium text-white/85">{title}</span><span className="text-[10px] text-white/40">{hint}</span></div>
      <p className="mb-2 mt-1 text-[11px] leading-relaxed text-white/45">{desc}</p>
      <div className="space-y-1.5">
        {items.length > 0 && <p className="text-[10px] text-white/35">Volume dB: 0 = original, -6 ≈ half as loud, -12 = background, -20 = very soft.</p>}
        {items.map((l, i) => (
          <div key={l.id} className="flex items-center gap-2 rounded-lg bg-white/[.03] px-2 py-1.5 text-xs">
            <Music className="h-3.5 w-3.5 shrink-0 text-indigo-300" />
            <span className="min-w-0 flex-1 truncate text-white/80" title={l.name}>{l.name}</span>
            <label title="Volume in decibels: 0 = original loudness, -6 = about half as loud, -12 = quiet background, -20 = very soft. The whole mix is normalized to -14 LUFS afterwards." className="flex items-center gap-1 text-[10px] text-white/45">Volume dB
              <input type="number" min={-40} max={6} step={1} value={l.db} onChange={(e) => { const db = Number(e.target.value); set((cur) => cur.map((x, k) => (k === i ? { ...x, db } : x))); }}
                className="w-12 rounded bg-black/30 px-1 py-0.5 text-right font-mono text-white outline-none" />
            </label>
            <button type="button" title="Remove" onClick={() => set((cur) => cur.filter((_, k) => k !== i))} className="text-white/40 hover:text-rose-300"><X className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        <Picker accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" label="Upload audio" multiple onDone={(ups) => set((cur) => [...cur, ...ups.map((u) => ({ ...u, db: def }))])} />
      </div>
      {items.length > 0 ? (
        <label className="mt-2 flex items-center justify-between gap-3 text-[11px] text-white/55">
          <span>Also generate AI layers<span className="block text-[10px] text-white/35">{ai ? "On: your audio + AI layers are mixed together." : "Off: only your uploaded audio is used here."}</span></span>
          <Toggle on={ai} set={setAi} />
        </label>
      ) : <p className="mt-2 text-[10px] text-white/35">Nothing uploaded: AI generates this layer automatically.</p>}
    </div>
  );
}

/** Manual mode: per scene pick AI or your own video/image; add your own ambience beds and triggers. Anything left empty stays automatic. */
/** animated(i) = an uploaded image in scene i is turned into AI video (otherwise it gets free camera motion). */
/** videoOnly = AI video is off: the panel stays open and every scene needs an uploaded video. */
export default function ManualAssets({ value, set, scenes, videoOnly = false, totalMinutes = 120, animated = () => false }: { value: ManualState; set: (m: ManualState | ((prev: ManualState) => ManualState)) => void; scenes: number; videoOnly?: boolean; totalMinutes?: number; animated?: (scene: number) => boolean }) {
  const sceneSec = (totalMinutes * 60) / scenes;
  const vids = Array.from({ length: scenes }, (_, k) => value.scenes[k]).filter((x) => x?.kind === "video") as Upload[];
  const loopInfo = (u: Upload) => (u.duration ? `${u.duration.toFixed(1)}s → seamless loop ×${Math.round(sceneSec / Math.max(u.duration - Math.min(1, u.duration / 4), 0.5)).toLocaleString()} (${Math.round(sceneSec / 60)} min)` : "");
  const [openState, setOpen] = useState(false);
  const open = openState || videoOnly;
  const used = Object.keys(value.scenes).filter((k) => Number(k) < scenes).length + value.beds.length + value.triggers.length;
  return (
    <Card>
      <button type="button" onClick={() => setOpen(!open)} className="w-full text-left">
        <CardHead title="Manual assets" sub={videoOnly ? "AI video is OFF: upload at least 1 short video (5-10 s). It is looped seamlessly to the full length." : used ? `${used} upload(s) in use · the rest is generated by AI` : "Optional: use your own clips, images and sounds instead of AI"} right={videoOnly ? <span className="text-xs text-amber-300">Required</span> : <span className="text-xs text-indigo-300">{open ? "Hide" : "Open"}</span>} />
      </button>
      {open && (
        <div className="space-y-4 border-t border-white/5 p-5">
          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-[11px] leading-relaxed text-white/60">
            <p className="mb-1 font-medium text-white/85">How manual mode works</p>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Every slot you leave empty is made by AI as usual. Upload only what you want to replace.</li>
              <li>Uploaded parts skip the paid AI step for that part, so the video costs less.</li>
              <li>The AI Director still writes the title, description, tags and the prompts for scenes you didn't upload.</li>
              <li>Uploaded files are saved on this computer (data/uploads). Each video launch uses only the files shown here.</li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-medium text-white/85">Scenes (visuals)</p>
            {videoOnly && <p className="mt-1 text-[11px] leading-relaxed text-amber-200/80">Looping: a 5-10 s clip is enough. Its end is crossfaded into its start so it repeats for the whole {totalMinutes} min without a visible jump. With one video, every scene uses it; upload more to give scenes their own look.</p>}
            <p className="mb-2 mt-1 text-[11px] leading-relaxed text-white/45">The video is split into {scenes} chapters of equal length. For each chapter, upload a <b className="text-white/70">video</b> (mp4, mov, webm, mkv; it is looped seamlessly for the whole chapter, so a short 5–30s loop is enough) or an <b className="text-white/70">image</b> (png, jpg, webp). An image replaces the AI image: no image API is used. In AI Video mode it is sent to kie.ai and animated into an AI video (paid clips); in Budget mode, and in Hybrid from scene 2, it gets free camera motion instead. Best: 16:9, at least 1280×720 (other shapes are cropped to 16:9). The badge shows <span className="text-indigo-300">AI</span> or <span className="text-emerald-300">Your video/image</span>.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: scenes }, (_, i) => {
                const u0 = value.scenes[i];
                const u = videoOnly && u0?.kind !== "video" ? undefined : u0; // images don't count when AI video is off
                return (
                  <div key={i} className="rounded-xl border border-white/10 bg-white/[.02] p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-mono text-[10px] text-white/40">SCENE {i + 1}</span>
                      {u ? <span className="text-[10px] text-emerald-300">Your {u.kind}{u.kind === "image" ? (animated(i) ? " → AI video" : " → camera motion") : ""}</span> : videoOnly ? (vids.length ? <span className="text-[10px] text-white/45">Reuses your video</span> : <span className="text-[10px] text-amber-300">Video required</span>) : <span className="flex items-center gap-1 text-[10px] text-indigo-300"><Sparkles className="h-3 w-3" />AI</span>}
                    </div>
                    {u ? (
                      <div className="flex items-center gap-2 rounded-lg bg-white/[.03] px-2 py-1.5 text-xs">
                        {u.kind === "video" ? <Film className="h-3.5 w-3.5 shrink-0 text-emerald-300" /> : <img src={uploadUrl(u.id)} alt="" className="h-9 w-16 shrink-0 rounded object-cover" />}
                        <span className="min-w-0 flex-1 truncate text-white/80" title={u.name}>{u.name}</span>
                        <span className="text-[10px] text-white/35" title="Clip length → how many times it repeats to fill this scene">{u.kind === "video" && u.duration ? loopInfo(u) : fmt(u.size)}</span>
                        <button type="button" title="Use AI instead" onClick={() => set((v) => { const s = { ...v.scenes }; delete s[i]; return { ...v, scenes: s }; })} className="text-white/40 hover:text-rose-300"><X className="h-3.5 w-3.5" /></button>
                      </div>
                    ) : (
                      <Picker accept={videoOnly ? "video/*,.mp4,.mov,.webm,.mkv,.m4v" : "video/*,image/*,.mp4,.mov,.webm,.mkv,.png,.jpg,.jpeg,.webp"} label={videoOnly ? (vids.length ? "Optional: another video for this scene" : "Upload video (required)") : "Upload video or image"} onDone={([up]) => { if (videoOnly && up.kind !== "video") { alert("AI video is off: please upload a video file (mp4, mov, webm, mkv)."); return; } set((v) => ({ ...v, scenes: { ...v.scenes, [i]: up } })); }} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <LayerList title="Ambience beds" hint="continuous, looped" desc="The background sound that plays the whole time, e.g. steady rain, fire crackle, wind, white noise. Each file is rebuilt from random pieces into a 10-minute loop that never repeats audibly (a 10-60 s clip is enough; silence at the start/end is cut). Clips with distinct events (a thunder roll, waves) keep each event whole. Several beds are mixed together." items={value.beds} set={(f) => set((v) => ({ ...v, beds: f(v.beds) }))} def={-12} ai={value.aiBeds} setAi={(aiBeds) => set((v) => ({ ...v, aiBeds }))} />
            <LayerList title="Triggers" hint="one-shots, random time + pan" desc="Short sounds placed now and then for variety, e.g. a thunder clap, a door creak, a page turn. Each plays every 45–180 seconds at a random moment and left/right position, a little different in pitch and level every time. Silence before/after the sound is cut automatically." items={value.triggers} set={(f) => set((v) => ({ ...v, triggers: f(v.triggers) }))} def={-18} ai={value.aiTriggers} setAi={(aiTriggers) => set((v) => ({ ...v, aiTriggers }))} />
          </div>
        </div>
      )}
    </Card>
  );
}
