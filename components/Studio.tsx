"use client";
import { useEffect, useRef, useState } from "react";
import { Sparkles, CheckCircle2, Loader2, Circle, Play, Pause, Terminal, ChevronDown, FileJson, Wand2, ShieldCheck } from "lucide-react";
import { Card, CardHead, Badge, Bar, Seg, Toggle } from "./ui";
import NicheSelect from "./NicheSelect";
import { findNiche } from "@/lib/niches";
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

const STEPS = ["AI Director (JSON & SEO)", "4K Keyframes & Veo/Kling Clips", "ElevenLabs Binaural Audio", "FFmpeg Stitching & Loudness (-14 LUFS)", "Originality Check & YouTube Upload"];
const THUMBS = ["from-sky-800 to-slate-950", "from-indigo-800 to-slate-950", "from-emerald-900 to-slate-950", "from-amber-900 to-slate-950"];

export default function Studio({ channel, channels, setActive, notify, preset }: { channel: Channel; channels: Channel[]; setActive: (id: string) => void; notify: (s: string) => void; preset?: { niche?: string; prompt?: string; at: number } | null }) {
  const [niche, setNiche] = useState(channel.niche);
  const [prompt, setPrompt] = useState(PRESETS[0].p);
  const [dur, setDur] = useState<"60 Mins" | "120 Mins">("120 Mins");
  const [res, setRes] = useState<"4K 24fps" | "1080p">("4K 24fps");
  const [scenes, setScenes] = useState<"4 Scenes" | "6 Scenes">("4 Scenes");
  const [shorts, setShorts] = useState(true);
  const [mode, setMode] = useState<"Prime-Time 21:00" | "Private Draft">("Prime-Time 21:00");
  const [prog, setProg] = useState([100, 100, 72, 0, 0]);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState(false);
  const [json, setJson] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [jobLogs, setJobLogs] = useState<string[]>(["Ready. Launch a pipeline to see live logs here."]);
  const [result, setResult] = useState<{ video?: string; shorts?: string[]; youtubeId?: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [kieCfg, setKieCfg] = useState<{ kieKey?: string; kieModels?: KieSelection; kiePrices?: Record<string, number> } | null>(null);
  useEffect(() => { api<typeof kieCfg>("/api/settings").then(setKieCfg).catch(() => {}); }, []);

  useEffect(() => setNiche(channel.niche), [channel.id, channel.niche]);
  useEffect(() => { if (preset) { if (preset.niche) setNiche(preset.niche); if (preset.prompt) setPrompt(preset.prompt); } }, [preset]);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const n = findNiche(niche);
  type JobDTO = { id: string; status: string; error?: string; steps: { progress: number; state: string }[]; logs: string[]; output?: { video?: string; shorts?: string[]; youtubeId?: string }; blueprint?: { youtube_seo_packaging?: { title: string } } };
  const launch = async () => {
    if (timer.current) clearInterval(timer.current);
    setErr(null); setResult(null); setTitle(null); setProg([0, 0, 0, 0, 0]); setRunning(true); setLogs(true);
    try {
      const job = await post<JobDTO>("/api/jobs", { channelId: channel.id, niche, prompt, options: { durationMin: dur === "60 Mins" ? 60 : 120, scenes: scenes === "6 Scenes" ? 6 : 4, resolution: res === "1080p" ? "1080p" : "4k", shorts, publish: mode === "Private Draft" ? "draft" : "schedule" } });
      timer.current = setInterval(async () => {
        const j = await api<JobDTO>(`/api/jobs/${job.id}`).catch(() => null);
        if (!j) return;
        setProg(j.steps.map((x) => x.progress)); setJobLogs(j.logs);
        if (j.blueprint?.youtube_seo_packaging?.title) setTitle(j.blueprint.youtube_seo_packaging.title);
        if (j.status === "done" || j.status === "error") {
          clearInterval(timer.current!); setRunning(false);
          if (j.status === "done") { setResult(j.output ?? null); notify(`✅ Video ready for ${channel.name}`); } else { setErr(j.error || "Pipeline failed"); notify("❌ Pipeline failed"); }
        }
      }, 1200);
    } catch (e) { setRunning(false); setErr((e as Error).message); }
  };
  const overall = Math.round(prog.reduce((a, b) => a + b, 0) / 5);
  const fallbackCost = ((dur === "120 Mins" ? 0.42 : 0.28) * (res === "4K 24fps" ? 1 : 0.7) * (scenes === "6 Scenes" ? 1.3 : 1) + (shorts ? 0.04 : 0));
  const kieEst = kieCfg?.kieKey ? estimateVideoCost({ ...DEFAULT_SELECTION, ...(kieCfg.kieModels || {}) }, scenes === "6 Scenes" ? 6 : 4, 4, kieCfg.kiePrices || {}) : null;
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
            <div className="mb-2 flex items-center justify-between"><span className="text-xs text-white/45">Concept prompt</span><button onClick={() => setPrompt(prompt + " Add subtle seasonal variation between scenes and a hand-crafted intro shot.")} className="flex items-center gap-1 text-xs text-indigo-300 hover:text-indigo-200"><Wand2 className="h-3 w-3" />Enhance with AI</button></div>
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
          <span className="flex items-center gap-2 text-white/45">Duration <Seg opts={["60 Mins", "120 Mins"]} v={dur} set={setDur} /></span>
          <span className="flex items-center gap-2 text-white/45">Resolution <Seg opts={["4K 24fps", "1080p"]} v={res} set={setRes} /></span>
          <span className="flex items-center gap-2 text-white/45">Chapters <Seg opts={["4 Scenes", "6 Scenes"]} v={scenes} set={setScenes} /></span>
          <span className="flex items-center gap-2 text-white/45">Auto Shorts 9:16 <Toggle on={shorts} set={setShorts} /></span>
          <span className="flex items-center gap-2 text-white/45">Publish <Seg opts={["Prime-Time 21:00", "Private Draft"]} v={mode} set={setMode} /></span>
        </div>
        <div className="mt-5 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono text-xs text-white/45">{kieEst ? "kie.ai est." : "Est."} cost <span className="text-white">${cost}</span> · ETA ~{dur === "120 Mins" ? 14 : 9} min</span>
          <div className="flex gap-2">
            <button onClick={() => setJson(!json)} className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm text-white/70 hover:bg-white/5"><FileJson className="h-4 w-4" />Blueprint</button>
            <button onClick={launch} disabled={running} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-[0_0_30px_rgba(99,102,241,.45)] transition hover:brightness-110 disabled:opacity-60">
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{running ? "Pipeline running…" : "Launch Full Auto Pipeline"}
            </button>
          </div>
        </div>
        {json && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-xl border border-white/10 bg-black/40 p-4 font-mono text-[11px] leading-relaxed text-white/70">{JSON.stringify({
            project_metadata: { niche_category: n?.category, niche, target_duration_minutes: dur === "120 Mins" ? 120 : 60, use_native_video_audio: !!n?.native, channel: channel.name, language: channel.language },
            visual_scenes: Array.from({ length: scenes === "6 Scenes" ? 6 : 4 }, (_, i) => ({ scene_number: i + 1, duration_minutes: (dur === "120 Mins" ? 120 : 60) / (scenes === "6 Scenes" ? 6 : 4), video_motion_prompt: "static locked tripod shot, seamless micro-motion, no camera pan or zoom" })),
            audio_architecture: { continuous_bed: ["…"], random_triggers: ["…"], whisper_script: { enabled: !!n?.voice } },
            youtube_seo_packaging: { title: "…", tags: ["…"], shorts_hook_caption: "…" },
          }, null, 2)}</pre>
        )}
      </Card>

      {/* tracker */}
      <Card>
        <CardHead title="Active Job" sub={title ? `${channel.name} · “${title}”` : `${channel.name} · ${niche}`} right={<span className="font-mono text-sm text-white">{overall}%</span>} />
        <div className="grid gap-3 p-5 md:grid-cols-5">
          {STEPS.map((s, i) => {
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
                {i === 1 && v > 30 && <div className="mt-3 grid grid-cols-4 gap-1">{THUMBS.map((t, k) => <div key={k} className={`aspect-video rounded bg-gradient-to-br ${t} ring-1 ring-white/10`} />)}</div>}
                {i === 2 && v > 0 && <Wave />}
                {i === 4 && done && <p className="mt-2 flex items-center gap-1 text-[10px] text-emerald-400"><ShieldCheck className="h-3 w-3" />Reused-content risk: LOW</p>}
              </div>
            );
          })}
        </div>
        {err && <p className="mx-5 mb-4 rounded-lg bg-rose-500/10 p-3 text-xs text-rose-300">{err}</p>}
        {result?.video && (
          <div className="mx-5 mb-5 grid gap-4 md:grid-cols-[1fr_auto]">
            <video src={result.video} controls className="w-full rounded-xl border border-white/10" />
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

function Wave() {
  const [play, setPlay] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const toggle = () => {
    if (play) { ctx.current?.close(); ctx.current = null; setPlay(false); return; }
    const ac = new AudioContext(); ctx.current = ac;
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = ac.createGain(); g.gain.value = 0.5; src.connect(g).connect(ac.destination); src.start(); setPlay(true);
  };
  useEffect(() => () => { ctx.current?.close(); }, []);
  return (
    <div className="mt-3 flex items-center gap-2">
      <button onClick={toggle} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white">{play ? <Pause className="h-3 w-3" /> : <Play className="ml-0.5 h-3 w-3" />}</button>
      <div className="flex h-6 flex-1 items-center gap-[2px]">
        {Array.from({ length: 22 }).map((_, i) => <span key={i} className={`w-full rounded-full bg-indigo-400/70 ${play ? "animate-wave" : ""}`} style={{ height: `${30 + ((i * 37) % 70)}%`, animationDelay: `${i * 0.06}s` }} />)}
      </div>
    </div>
  );
}
