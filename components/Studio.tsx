"use client";
import { useEffect, useRef, useState } from "react";
import { Sparkles, CheckCircle2, Loader2, Circle, Terminal, ChevronDown, FileJson, Wand2, ShieldCheck, RotateCcw, AlertTriangle } from "lucide-react";
import { nextPrimeTime } from "@/lib/schedule";
import { Card, CardHead, Badge, Bar, Seg, Toggle } from "./ui";
import NicheSelect from "./NicheSelect";
import ManualAssets, { emptyManual, manualPayload, type ManualState } from "./ManualAssets";
import { findNiche } from "@/lib/niches";
import { DURATION_HOURS, sceneCount, videoDurationMin } from "@/lib/plans";

const SCENE_OPTS = ["1 Scene", "2 Scenes", "4 Scenes", "6 Scenes"];
import { type Channel } from "@/lib/data";
import { api, post } from "@/lib/api";
import { estimateVideoCost, DEFAULT_SELECTION, type KieSelection } from "@/lib/kie-catalog";

const PRESETS = [
  { e: "🌧️", l: "Rain & Thunder", n: "Rain and Thunderstorm Sounds", p: "A secluded pine cabin during a heavy midnight thunderstorm. Rain streaks down a fogged window, a warm reading lamp glows inside, distant thunder rolls every few minutes. 4 scenes: window close-up, porch with dripping gutter, forest canopy in rain, cozy bed with rain beyond the glass." },
  { e: "🔪", l: "Macro & Tactile Cutting", n: "Kinetic Sand Cutting and Slicing", p: "Ultra-macro shots of pastel kinetic sand cubes sliced with a sharp knife on a marble surface. Crisp crunchy foley, soft studio light, no hands visible except gloved fingertips." },
  { e: "🔥", l: "Cozy Fireplace & Study", n: "Fireplace and Crackling Wood", p: "Stone fireplace in a snowy log cabin library. Crackling oak logs, steaming tea on a wooden desk, snow falling outside a tall window, old books and a ticking clock." },
  { e: "🎙️", l: "Binaural Whisper & Spa", n: "Spa and Facial Treatment Roleplay", p: "A calm luxury spa treatment roleplay with soft ear-to-ear whispers, gentle brushing, warm towels and skincare application. Soft candlelight and eucalyptus steam." },
  { e: "🍳", l: "Culinary & Sizzling", n: "Survival Cooking in Nature", p: "Cooking steak in a cast iron pan over a campfire in a misty forest while light rain falls on the tarp above. Sizzling, crackling fire, birds at dawn." },
];

const STEPS = ["AI Director (JSON & SEO)", "Keyframes & Video Clips", "AI Sound Design", "Render & Loudness (-14 LUFS)", "Originality Check & Upload"];
/** Local time of the next 21:00 New York slot, e.g. "Sun 09:00 WIB", so the user knows when a scheduled video goes live. */
const primeLocal = () => nextPrimeTime().toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" });

export default function Studio({ channel, channels, setActive, notify, preset }: { channel: Channel; channels: Channel[]; setActive: (id: string) => void; notify: (s: string) => void; preset?: { niche?: string; prompt?: string; at: number } | null }) {
  const [niche, setNiche] = useState(channel.niche);
  const [prompt, setPrompt] = useState(PRESETS[0].p);
  const [dur, setDur] = useState(120); // minutes, 1-9 hours
  const [res, setRes] = useState<"4K 24fps" | "1080p">("4K 24fps");
  const [scenes, setScenes] = useState("4 Scenes");
  const [sounds, setSounds] = useState<"1" | "2" | "3" | "4">("2");
  const [shorts, setShorts] = useState(true);
  const [mode, setMode] = useState<"Prime-Time 21:00" | "Private Draft">("Prime-Time 21:00");
  const [manual, setManual] = useState<ManualState>(emptyManual);
  const [visual, setVisual] = useState<"AI Video" | "Hybrid" | "Budget">("AI Video");
  const [aiVideo, setAiVideo] = useState(true); // off = every scene must use an uploaded video
  // render engine (remembered in this browser); unavailable GPUs are disabled
  type Enc = "auto" | "cpu" | "amd" | "nvidia";
  const [encoder, setEncoderState] = useState<Enc>("auto");
  const [encAvail, setEncAvail] = useState<{ amd: boolean; nvidia: boolean } | null>(null);
  useEffect(() => {
    try { const v = localStorage.getItem("af.encoder") as Enc | null; if (v) setEncoderState(v); } catch { /* storage blocked */ }
    api<{ amd: boolean; nvidia: boolean }>("/api/render").then(setEncAvail).catch(() => {});
  }, []);
  useEffect(() => { if (encAvail && ((encoder === "amd" && !encAvail.amd) || (encoder === "nvidia" && !encAvail.nvidia))) setEncoderState("auto"); }, [encAvail, encoder]);
  const setEncoder = (v: Enc) => { setEncoderState(v); try { localStorage.setItem("af.encoder", v); } catch { /* storage blocked */ } };
  const nSc = sceneCount(parseInt(scenes));
  // AI video off: at least one uploaded video (scenes without one reuse it, looped seamlessly)
  const hasVideo = Array.from({ length: nSc }, (_, i) => manual.scenes[i]?.kind === "video").some(Boolean);
  const missingVideos = aiVideo || hasVideo ? [] : [0];
  const [prog, setProg] = useState([0, 0, 0, 0, 0]);
  const [stepNames, setStepNames] = useState<string[]>(STEPS);
  const [jobBp, setJobBp] = useState<unknown>(null);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState(false);
  const [json, setJson] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [jobLogs, setJobLogs] = useState<string[]>(["Ready. Launch a pipeline to see live logs here."]);
  const [result, setResult] = useState<{ video?: string; shorts?: string[]; youtubeId?: string; risk?: number; publishAt?: string; privacy?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [kieCfg, setKieCfg] = useState<{ kieKey?: string; kieModels?: KieSelection; kiePrices?: Record<string, number>; previewMode?: boolean; youtube?: Record<string, { connected: boolean; title?: string }> } | null>(null);
  useEffect(() => { api<typeof kieCfg>("/api/settings").then(setKieCfg).catch(() => {}); }, []);

  useEffect(() => setNiche(channel.niche), [channel.id, channel.niche]);
  useEffect(() => { if (preset) { if (preset.niche) setNiche(preset.niche); if (preset.prompt) setPrompt(preset.prompt); } }, [preset]);
  // Concept prompt changes only when the user clicks "Generate new concept"; the result always stays on the selected niche.
  const [conceptBusy, setConceptBusy] = useState(false);
  const newConcept = async (forNiche = niche) => {
    setConceptBusy(true);
    try { const r = await post<{ concept: string }>("/api/concept", { niche: forNiche, scenes: nSc, channelId: channel.id }); if (r.concept) setPrompt(r.concept); }
    catch { /* keep the current prompt */ }
    finally { setConceptBusy(false); }
  };
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const n = findNiche(niche);
  type JobDTO = { id: string; status: string; error?: string; steps: { name: string; progress: number; state: string }[]; logs: string[]; output?: { video?: string; shorts?: string[]; youtubeId?: string; risk?: number; publishAt?: string; privacy?: string }; blueprint?: { youtube_seo_packaging?: { title: string } } };
  const [jobId, setJobId] = useState<string | null>(null);
  // all jobs still in progress, so the Active Job card can switch between them
  type ListJob = { id: string; title?: string; niche: string; status: string; steps: { progress: number }[]; options?: { durationMin: number; resolution: string; visual?: string }; timing?: Record<string, { start?: number; end?: number }> };
  const [activeJobs, setActiveJobs] = useState<ListJob[]>([]);
  const [history, setHistory] = useState<ListJob[]>([]);
  useEffect(() => {
    const load = () => api<ListJob[]>("/api/jobs").then((js) => { setActiveJobs(js.filter((x) => x.status === "running" || x.status === "queued")); setHistory(js.filter((x) => x.status === "done")); }).catch(() => {});
    load(); const t = setInterval(load, 5000); return () => clearInterval(t);
  }, []);
  const follow = (id: string) => { setErr(null); setResult(null); setTitle(null); setJobBp(null); setRunning(true); setLogs(true); watch(id); };
  // Coming back to Studio (tab switch remounts it): pick up the job that is running instead of showing an empty tracker.
  const picked = useRef(false);
  useEffect(() => { if (picked.current || jobId || !activeJobs.length) return; picked.current = true; follow((activeJobs.find((x) => x.status === "running") ?? activeJobs[0]).id); }, [activeJobs, jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  const watch = (id: string) => {
    if (timer.current) clearInterval(timer.current);
    setJobId(id);
    timer.current = setInterval(async () => {
        const j = await api<JobDTO>(`/api/jobs/${id}`).catch((e: Error) => (/not found/i.test(e.message) ? "gone" as const : null));
        if (j === "gone") { clearInterval(timer.current!); setRunning(false); setErr("This job no longer exists (deleted)."); return; }
        if (!j) return; // server busy or restarting: try again on the next tick
        setProg(j.steps.map((x) => x.progress)); setStepNames(j.steps.map((x) => x.name)); setJobLogs(j.logs); if (j.blueprint) setJobBp(j.blueprint);
        if (j.blueprint?.youtube_seo_packaging?.title) setTitle(j.blueprint.youtube_seo_packaging.title);
        if (j.status === "done" || j.status === "error") {
          clearInterval(timer.current!); setRunning(false);
          if (j.status === "done") { setResult(j.output ?? null); notify(`✅ Video ready for ${channel.name}`); } else { setErr(j.error || "Pipeline failed"); notify("❌ Pipeline failed"); }
        }
      }, 1200);
  };
  // Launch never waits for other jobs: the server keeps a FIFO queue (MAX_PARALLEL_JOBS renders at once).
  // While another job is being watched, the new one is just added to the queue and the view stays where it is.
  const [submitting, setSubmitting] = useState(false);
  const [count, setCount] = useState(1); // how many videos to queue in one click
  const busy = running || activeJobs.length > 0;
  const launch = async () => {
    setSubmitting(true);
    const queueing = busy;
    if (!queueing) { setErr(null); setResult(null); setTitle(null); setJobBp(null); setProg([0, 0, 0, 0, 0]); setRunning(true); setLogs(true); }
    const options = { durationMin: dur, scenes: nSc, resolution: res === "1080p" ? "1080p" : "4k", shorts, publish: mode === "Private Draft" ? "draft" : "schedule", manual: manualPayload(manual, nSc), visual: !aiVideo ? "upload" : visual === "Budget" ? "budget" : visual === "Hybrid" ? "hybrid" : "ai", encoder, aiThumb: false, soundLayers: Number(sounds) };
    let first: JobDTO | null = null, made = 0;
    try {
      for (let k = 0; k < count; k++) {
        // video 1 uses the concept in the box; every extra video gets its own fresh concept (never two copies)
        const fresh = async () => (await post<{ concept?: string }>("/api/concept", { niche, scenes: nSc, channelId: channel.id }).catch(() => null))?.concept || "";
        let p = k === 0 ? prompt : (await fresh()) || prompt;
        let job: JobDTO;
        try { job = await post<JobDTO>("/api/jobs", { channelId: channel.id, niche, prompt: p, options }); }
        catch (e) {
          // the server refuses a concept this channel already used (it would make a look-alike video on YouTube)
          if (!/already used/i.test((e as Error).message)) throw e;
          if (!confirm("This concept was already used for another video on this channel. Two videos from the same concept look like copies to viewers and to YouTube.\n\nOK = write a fresh concept for this niche and launch\nCancel = don't launch")) throw new Error("Not launched: pick or generate a new concept first.");
          p = await fresh();
          if (!p) throw new Error("Could not write a new concept right now. Edit the concept text and launch again.");
          setPrompt(p);
          job = await post<JobDTO>("/api/jobs", { channelId: channel.id, niche, prompt: p, options });
        }
        first ||= job; made++;
        setActiveJobs((a) => [...a, { id: job.id, niche, status: "queued", steps: job.steps }]);
      }
      if (queueing || made > 1) notify(`➕ ${made} video(s) added to the queue. They start one after another automatically.`);
      if (!running && first) watch(first.id);
    } catch (e) {
      if (!made && !queueing) setRunning(false);
      setErr(`${made ? `${made} of ${count} added. ` : ""}${(e as Error).message}`);
    }
    finally { setSubmitting(false); }
  };
  // Studio settings are remembered per channel (this browser), so each channel opens with its own usual setup
  const presetKey = `af.preset.${channel.id}`;
  const loadedPreset = useRef<string | null>(null);
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(presetKey) || "null");
      if (p) { setDur(p.dur === "60 Mins" ? 60 : videoDurationMin(p.dur)); setRes(p.res ?? "4K 24fps"); setScenes(SCENE_OPTS.includes(p.scenes) ? p.scenes : "4 Scenes"); setVisual(p.visual ?? "AI Video"); setAiVideo(p.aiVideo ?? true); setShorts(p.shorts ?? true); setMode(p.mode ?? "Prime-Time 21:00"); setSounds(p.sounds ?? "2"); }
    } catch { /* storage blocked or bad JSON */ }
    loadedPreset.current = presetKey;
  }, [presetKey]);
  useEffect(() => {
    if (loadedPreset.current !== presetKey) return; // don't save the previous channel's values under the new channel
    try { localStorage.setItem(presetKey, JSON.stringify({ dur, res, scenes, visual, aiVideo, shorts, mode, sounds })); } catch { /* storage blocked */ }
  }, [presetKey, dur, res, scenes, visual, aiVideo, shorts, mode, sounds]);
  // Continue a failed job: finished steps, downloaded files and in-flight kie.ai tasks are reused, so nothing is paid twice.
  const resume = async () => {
    if (!jobId) return;
    setErr(null); setRunning(true); setLogs(true);
    try { await post(`/api/jobs/${jobId}/resume`, {}); watch(jobId); notify("↻ Resuming from the failed step"); }
    catch (e) { setRunning(false); setErr((e as Error).message); }
  };
  const overall = Math.round(prog.reduce((a, b) => a + b, 0) / 5);
  const fallbackCost = ((dur >= 120 ? 0.42 : 0.28) * (res === "4K 24fps" ? 1 : 0.7) * ({ 1: 0.55, 2: 0.7, 4: 1, 6: 1.3 }[nSc] ?? 1) + (shorts ? 0.04 : 0));
  // sound layers: the AI Director writes up to 4 beds + 6 triggers, typically ~8 paid sound generations
  const ownKinds = Array.from({ length: nSc }, (_, i) => manual.scenes[i]?.kind);
  const own = { images: ownKinds.filter((k) => k === "image").length, videos: ownKinds.filter((k) => k === "video").length, videosInAi: ownKinds.slice(0, visual === "Hybrid" ? 1 : nSc).filter((k) => k === "video").length };
  const kieEst = kieCfg?.kieKey ? estimateVideoCost({ ...DEFAULT_SELECTION, ...(kieCfg.kieModels || {}) }, nSc, Number(sounds), kieCfg.kiePrices || {}, visual === "Budget", !aiVideo, visual === "Hybrid" ? 1 : nSc, own) : null;
  // ETA from this machine's own finished jobs with the same length and resolution (median), else a rough first guess
  const durMin = dur, resKey = res === "1080p" ? "1080p" : "4k";
  const past = history.filter((h) => h.options?.durationMin === durMin && h.options?.resolution === resKey && h.timing?.[0]?.start && h.timing?.[4]?.end).map((h) => (h.timing![4].end! - h.timing![0].start!) / 60e3).sort((a, b) => a - b).slice(-7);
  const eta = past.length ? `~${Math.round(past[Math.floor(past.length / 2)])} min (from your last ${past.length} video${past.length > 1 ? "s" : ""})` : `~${Math.round((visual === "Budget" || !aiVideo ? 4 : visual === "Hybrid" ? 8 : 15) + (resKey === "4k" ? 20 : 8) + durMin / 8)} min (first-run estimate, incl. upload)`;
  // + the thumbnail picture (dedicated model, default Seedream)
  const cost = (kieEst ? kieEst.total : fallbackCost).toFixed(2) + (kieEst && !kieEst.complete ? "+" : "");

  return (
    <div className="space-y-6">
      {/* channel context */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-white/45">Producing for</span>
        <select value={channel.id} onChange={(e) => setActive(e.target.value)} className="rounded-xl border border-white/10 bg-card px-3 py-2 text-sm text-white outline-none">
          {channels.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.niche}</option>)}
        </select>
        <Badge>{channel.language}</Badge><Badge>{channel.persona}</Badge><Badge tone="indigo">{channel.cadence}</Badge>
      </div>

      {kieCfg?.previewMode && <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>Preview mode is ON</b> (Settings): every job renders a ~30 s 720p test and is NOT uploaded, whatever you pick below. Turn it off in Settings for real videos.</span></div>}
      {kieCfg && !kieCfg.youtube?.[channel.id]?.connected && <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span><b>{channel.name}</b> is not connected to YouTube: videos are rendered and saved on this computer but not uploaded. Connect it in Settings → YouTube Accounts.</span></div>}
      {/* presets */}
      <div className="flex gap-3 overflow-x-auto pb-1">
        {PRESETS.map((p) => (
          <button key={p.l} onClick={() => { setPrompt(p.p); setNiche(p.n); }} className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm transition ${niche === p.n ? "border-indigo-500/60 bg-indigo-500/10 text-white" : "border-white/10 bg-card text-white/70 hover:border-white/20"}`}>
            <span className="text-lg">{p.e}</span>{p.l}
          </button>
        ))}
      </div>

      {/* command box */}
      <Card className="p-5">
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="mb-2 flex items-center justify-between"><span className="text-xs text-white/45">Concept prompt</span><button onClick={() => newConcept()} disabled={conceptBusy} title="Write a fresh concept for the selected niche, different from your recent videos. Only changes when you click." className="flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200 disabled:opacity-60">{conceptBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}{conceptBusy ? "Writing concept…" : "Generate new concept"}</button></div>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={6} className="w-full resize-none rounded-xl border border-white/10 bg-white/[.03] p-4 text-sm leading-relaxed text-white/90 outline-none focus:border-indigo-500/50" />
          </div>
          <div className="space-y-3">
            <NicheSelect value={niche} onChange={setNiche} />
            {n && (
              <div className="space-y-1.5 rounded-xl border border-white/10 bg-white/[.02] p-3 text-xs">
                <div className="flex justify-between"><span className="text-white/45">Category</span><span className="text-white">{n.category}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Est. RPM</span><span className="font-mono text-emerald-400">${n.rpm[0]}–{n.rpm[1]}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Native video audio</span><span className="text-white">{n.native ? "ON (foley sync)" : "OFF"}</span></div>
                <div className="flex justify-between"><span className="text-white/45">Whisper script</span><span className="text-white">{n.voice ? "ElevenLabs voice" : "Disabled"}</span></div>
              </div>
            )}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-white/5 pt-4 text-xs">
          <span className="flex items-center gap-2 text-white/45">Duration <select value={dur} onChange={(e) => setDur(Number(e.target.value))} title="Video length, 1 to 9 hours. Longer videos only take longer to render and more disk space: the AI visuals and sounds are made once and looped, so the AI cost stays the same." className="rounded-lg border border-white/10 bg-card px-2 py-1 text-xs text-white outline-none">{DURATION_HOURS.map((h) => <option key={h} value={h * 60}>{h} hour{h > 1 ? "s" : ""}</option>)}</select></span>
          <span className="flex items-center gap-2 text-white/45">Resolution <Seg opts={["4K 24fps", "1080p"]} v={res} set={setRes} /></span>
          <span className="flex items-center gap-2 text-white/45" title="Number of scenes (different shots), one chapter each. 1-2 scenes: one look for the whole video, cheaper, but YouTube shows no chapter bar (needs 3+) and the originality check marks it for review (private draft).">Chapters <Seg opts={SCENE_OPTS} v={scenes} set={setScenes} /></span>
          <span className="flex items-center gap-2 text-white/45" title="How many AI sounds are generated (each one is a paid request). 1 = one complete ambience, no accents. 2 = ambience + 1 accent (recommended). 3 = ambience + 2 accents. 4 = 2 ambience layers + 2 accents. Accents play at random times, each hit varied in pitch, level, pan and distance, so even 2 sounds stay natural for hours.">Sounds <Seg opts={["1", "2", "3", "4"]} v={sounds} set={setSounds} /></span>
          <span className="flex items-center gap-2 text-white/45" title="On: AI makes the visuals. Off: no AI visuals at all; you must upload a video for every scene (Manual assets).">AI Video <Toggle on={aiVideo} set={setAiVideo} /></span>
          {aiVideo && <span className="flex items-center gap-2 text-white/45" title="AI Video: AI image + AI video clip for every scene. Hybrid: scene 1 gets an AI video clip (first impression), the other scenes are AI images with free camera motion (about 65% cheaper). Budget: cheapest AI image (Z-Image, ~$0.004) + free camera motion, no video API. Best when the sound is what matters.">Visuals <Seg opts={["AI Video", "Hybrid", "Budget"]} v={visual} set={setVisual} /></span>}
          <span className="flex items-center gap-2 text-white/45">Render
            <span className="flex rounded-xl border border-white/10 bg-white/[.02] p-0.5">
              {([["auto", "Auto", "GPU for 4K, CPU for 1080p (fastest on this machine)"], ["cpu", "CPU", "libx264: works everywhere, best quality per file size"], ["amd", "AMD GPU", "AMD AMF hardware encoder"], ["nvidia", "NVIDIA GPU", "NVIDIA NVENC hardware encoder"]] as [Enc, string, string][]).map(([v, l, tip]) => {
                const off = (v === "amd" && encAvail && !encAvail.amd) || (v === "nvidia" && encAvail && !encAvail.nvidia);
                return <button key={v} type="button" disabled={!!off} onClick={() => setEncoder(v)} title={off ? `${l} not detected on this machine` : tip}
                  className={`rounded-lg px-2.5 py-1 text-xs transition ${encoder === v ? "bg-white/10 text-white" : "text-white/50 hover:text-white"} disabled:cursor-not-allowed disabled:opacity-30`}>{l}</button>;
              })}
            </span>
          </span>
          <span className="flex items-center gap-2 text-white/45" title="On: a 45 s vertical Short is cut from scene 1 and uploaded as its own video (same privacy / schedule) with a link to the full video.">Auto Shorts 9:16 <Toggle on={shorts} set={setShorts} /></span>
          <span className="flex items-center gap-2 text-white/45">Publish <Seg opts={["Prime-Time 21:00", "Private Draft"]} v={mode} set={setMode} />{mode === "Prime-Time 21:00" && <span className="text-[10px] text-white/35" title="21:00 New York time, converted to your clock">= {primeLocal()} your time</span>}</span>
        </div>
        <div className="mt-5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono text-xs text-white/45">{kieEst ? "kie.ai est." : "Est."} cost <span className="text-white">${cost}</span> · ETA {eta}{!aiVideo ? <span className={missingVideos.length ? "text-amber-300" : "text-emerald-300"}> · AI video off: {missingVideos.length ? "upload at least 1 short video (5-10 s)" : "your video(s) loop seamlessly to the full length"}</span> : visual === "Budget" ? <span className="text-emerald-300"> · Budget visuals: Z-Image + free camera motion, no video API</span> : visual === "Hybrid" && <span className="text-emerald-300"> · Hybrid: 1 AI video clip, other scenes free camera motion</span>}</span>
          <div className="flex gap-2">
            <button onClick={() => setJson(!json)} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm text-white/70 hover:bg-white/5"><FileJson className="h-4 w-4" />Blueprint</button>
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} title="How many videos to queue with one click. Extra videos each get their own fresh concept and render one after another." className="rounded-xl border border-white/10 bg-card px-2 text-sm text-white outline-none">{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}×</option>)}</select>
            <button onClick={launch} disabled={submitting || missingVideos.length > 0} title={missingVideos.length ? "AI video is off: upload at least one video first" : busy ? "A job is in progress: this one is added to the queue and starts automatically when the previous one finishes" : undefined} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_30px_rgba(99,102,241,.45)] transition hover:brightness-110 disabled:opacity-60">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{submitting ? "Adding…" : busy ? `Add ${count > 1 ? count + " videos" : ""} to Queue (${activeJobs.length} in progress)` : count > 1 ? `Launch ${count} videos` : "Launch Full Auto Pipeline"}
            </button>
          </div>
        </div>
        {json && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-[11px] leading-relaxed text-white/70">{jobBp ? `// blueprint written by the AI Director for the job shown below\n${JSON.stringify(jobBp, null, 2)}` : "// structure only: the AI Director writes the real blueprint when the job starts\n" + JSON.stringify({
            project_metadata: { niche_category: n?.category, niche, target_duration_minutes: dur, use_native_video_audio: !!n?.native, channel: channel.name, language: channel.language },
            visual_scenes: Array.from({ length: nSc }, (_, i) => ({ scene_number: i + 1, duration_minutes: dur / nSc, video_motion_prompt: "static locked tripod shot, seamless micro-motion, no camera pan or zoom" })),
            audio_architecture: { continuous_bed: ["…"], random_triggers: ["…"], whisper_script: { enabled: !!n?.voice } },
            youtube_seo_packaging: { title: "…", tags: ["…"], shorts_hook_caption: "…" },
          }, null, 2)}</pre>
        )}
      </Card>

      <ManualAssets value={manual} set={setManual} scenes={nSc} animated={(i) => aiVideo && !!kieCfg?.kieKey && (visual === "AI Video" || (visual === "Hybrid" && i === 0))} videoOnly={!aiVideo} totalMinutes={dur} />

      {/* tracker */}
      <Card>
        <CardHead title="Active Job" sub={title ? `${channel.name} · “${title}”` : `${channel.name} · ${niche}`} right={<span className="font-mono text-sm text-white">{overall}%</span>} />
        {(activeJobs.length > 1 || (activeJobs.length === 1 && activeJobs[0].id !== jobId)) && (
          <div className="mx-5 -mt-1 mb-1 flex flex-wrap items-center gap-2 text-xs text-white/50">
            <span>{activeJobs.length} job(s) in progress · watching:</span>
            <select value={jobId ?? ""} onChange={(e) => e.target.value && follow(e.target.value)} className="max-w-full rounded-lg border border-white/10 bg-card px-2 py-1 text-xs text-white outline-none">
              {!activeJobs.some((x) => x.id === jobId) && <option value="">{jobId ? "this job (finished)" : "choose a job…"}</option>}
              {activeJobs.map((x) => <option key={x.id} value={x.id}>{(x.title || x.niche).slice(0, 60)} · {x.status === "queued" ? "queued" : Math.round(x.steps.reduce((a, s) => a + s.progress, 0) / x.steps.length) + "%"}</option>)}
            </select>
          </div>
        )}
        <div className="grid gap-3 p-5 md:grid-cols-5">
          {stepNames.map((s, i) => {
            const v = prog[i]; const done = v >= 100; const act = !done && (i === 0 || prog[i - 1] >= 100) && (v > 0 || running);
            return (
              <div key={s} className={`rounded-xl border p-3 ${act ? "border-indigo-500/40 bg-indigo-500/5" : "border-white/5 bg-white/[.02]"}`}>
                <div className="flex items-center gap-2">
                  {done ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : act ? <Loader2 className="h-4 w-4 animate-spin text-indigo-300" /> : <Circle className="h-4 w-4 text-white/20" />}
                  <span className="font-mono text-[10px] text-white/40">STEP {i + 1}</span>
                  <span className="ml-auto font-mono text-[10px] text-white/50">{Math.round(v)}%</span>
                </div>
                <p className="mt-2 text-xs font-medium leading-snug text-white/85">{s}</p>
                <div className="mt-3"><Bar v={v} tone={done ? "from-emerald-400 to-teal-500" : undefined} /></div>
                {i === 4 && done && result?.risk !== undefined && <p className={`mt-2 flex items-center gap-1 text-[10px] ${result.risk < 30 ? "text-emerald-400" : "text-amber-300"}`}><ShieldCheck className="h-3 w-3" />Reused-content risk: {result.risk < 30 ? "LOW" : "REVIEW"} ({result.risk}%)</p>}
              </div>
            );
          })}
        </div>
        {err && (
          <div className="mx-5 mb-4 flex flex-col gap-3 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300 sm:flex-row sm:items-center sm:justify-between">
            <p>{err}</p>
            {jobId && !running && <button onClick={resume} className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-medium text-white hover:bg-white/15"><RotateCcw className="h-3.5 w-3.5" />Resume from failed step</button>}
          </div>
        )}
        {result?.video && (
          <div className="mx-5 mb-5 grid gap-4 md:grid-cols-[1fr_auto]">
            <div className="space-y-2"><video src={result.video} controls className="w-full rounded-xl border border-white/10" />
              <p className="text-xs text-white/60">{result.youtubeId ? <>YouTube: <a href={`https://studio.youtube.com/video/${result.youtubeId}/edit`} target="_blank" className="text-indigo-300 hover:underline">{result.youtubeId}</a> · {result.publishAt ? `scheduled ${new Date(result.publishAt).toLocaleString()}` : "private draft (publish it in YouTube Studio or the Queue)"}</> : "Not uploaded to YouTube (preview mode or channel not connected). The file is saved on this computer."}</p></div>
            <div className="flex gap-3 md:flex-col">{result.shorts?.map((s) => <video key={s} src={s} controls className="h-64 rounded-xl border border-white/10" />)}
              <a href={`${result.video}?download=1`} className="rounded-xl border border-white/10 px-3 py-2 text-center text-xs text-white/70 hover:bg-white/5">Download MP4</a></div>
          </div>
        )}
        <div className="border-t border-white/5">
          <button onClick={() => setLogs(!logs)} className="flex w-full items-center gap-2 px-5 py-3 text-xs text-white/55 hover:text-white"><Terminal className="h-3.5 w-3.5" />Live Terminal / FFmpeg Logs<ChevronDown className={`ml-auto h-4 w-4 transition ${logs ? "rotate-180" : ""}`} /></button>
          {logs && <div className="mx-5 mb-5 max-h-72 space-y-1 overflow-y-auto rounded-xl bg-black/50 p-4 font-mono text-[11px] text-emerald-300/80">{jobLogs.map((l, i) => <p key={i} className={l.includes("✗") ? "text-rose-400" : l.includes("⚠") ? "text-amber-300" : ""}>{l}</p>)}<p className="animate-pulse text-white/40">▍</p></div>}
        </div>
      </Card>
    </div>
  );
}

