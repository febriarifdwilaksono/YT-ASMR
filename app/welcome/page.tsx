import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Waves, Sparkles, Tv, ShieldCheck, TrendingUp, Bell, Users, Layers, Wand2, Clapperboard, AudioLines, Upload, Check, ArrowRight, ChevronDown } from "lucide-react";
import NicheExplorer from "@/components/landing/NicheExplorer";
import { PLANS } from "@/lib/plans";
import { NICHES } from "@/lib/niches";

export const metadata: Metadata = {
  title: "AuraFlow Studio: AI studio for long-form ASMR YouTube channels",
  description: `Plan, render and publish 1–2 hour ASMR and ambience videos with AI. Multi-scene 4K visuals, layered soundscapes, ${NICHES.length} niches, one project per channel, originality checks and growth insights.`,
  openGraph: { title: "AuraFlow Studio", description: "AI studio for long-form ASMR YouTube channels: from niche to scheduled upload.", images: ["/landing/dashboard.jpg"], type: "website" },
  twitter: { card: "summary_large_image", title: "AuraFlow Studio", description: "AI studio for long-form ASMR YouTube channels.", images: ["/landing/dashboard.jpg"] },
};

const STEPS = [
  { i: Wand2, t: "AI Director", d: "Pick a niche and a concept. The director writes a 4–6 scene production plan, soundscape layers and the SEO package (title, chapters, tags)." },
  { i: Clapperboard, t: "Visuals", d: "4K keyframes per scene, animated into seamless locked-camera loops with your chosen image/video models." },
  { i: AudioLines, t: "Sound design", d: "A continuous ambient bed plus randomly timed, randomly panned triggers, normalized to −14 LUFS for YouTube." },
  { i: Upload, t: "Render & publish", d: "FFmpeg stitches the 1–2 hour video, cuts a 9:16 Short, checks originality, then uploads and schedules it for prime time." },
];
const FEATURES = [
  { i: Tv, t: "One project per channel", d: "Run dozens of YouTube accounts, each with its own niche, voice, brand guide, schedule and Google connection." },
  { i: Layers, t: `${NICHES.length} ASMR niches`, d: "From rain and fireplaces to roleplay, restoration and mukbang, grouped into 14 categories, searchable." },
  { i: ShieldCheck, t: "Originality shield", d: "Multi-scene structure, varied audio layers and a reused-content risk score before anything is uploaded." },
  { i: TrendingUp, t: "Real growth insights", d: "Synced from YouTube Analytics: view trends, projected Partner Program date, weak CTR, upload consistency." },
  { i: Bell, t: "Alerts where you are", d: "Telegram, email or webhook when a video is ready, a render fails or a channel needs attention." },
  { i: Users, t: "Built for teams", d: "Workspaces, Owner/Editor/Reviewer/Viewer roles, email invitations, one dashboard for every client." },
];
const FAQ = [
  { q: "Does AuraFlow guarantee my channel gets monetized?", a: "No. YouTube alone decides Partner Program approval. AuraFlow is built around YouTube's rules (multi-scene videos, originality checks, AI-content disclosure) and shows your real progress toward the thresholds, but approval depends on your channel and YouTube's review." },
  { q: "Is AI-generated ASMR allowed on YouTube?", a: "YouTube allows AI-assisted content but requires disclosure of realistic altered or synthetic media and does not monetize mass-produced, repetitive content. AuraFlow sets the disclosure flag on upload and is designed to produce varied videos. Keep adding your own creative direction per channel." },
  { q: "Which AI services do I need?", a: "You connect your own keys: an LLM (Gemini or OpenAI) for the director, fal.ai for images and video, and ElevenLabs for sound. You pay those providers directly at their rates; without keys you can still test the full pipeline with offline stand-ins." },
  { q: "How many channels can I manage?", a: "Depends on the plan: from 1 channel on Free to 50 on Agency. Each channel is its own project with separate settings and its own YouTube connection." },
  { q: "Can I cancel anytime?", a: "Yes. Manage or cancel your subscription in the billing portal; you keep your plan until the end of the paid period, then move to Free. Your channels and videos are kept." },
  { q: "Can I self-host it?", a: "Yes. AuraFlow runs on your own server with Postgres and S3/R2 storage, and with billing disabled every workspace is unlimited." },
];

export default function Welcome() {
  const signedIn = !!cookies().get("af_session")?.value;
  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* nav */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-obsidian/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <a href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600"><Waves className="h-4 w-4" /></span>
            <span className="font-semibold">AuraFlow</span>
          </a>
          <nav className="hidden gap-6 text-sm text-white/60 md:flex">
            <a href="#how" className="hover:text-white">How it works</a><a href="#features" className="hover:text-white">Features</a>
            <a href="#niches" className="hover:text-white">Niches</a><a href="#pricing" className="hover:text-white">Pricing</a><a href="#faq" className="hover:text-white">FAQ</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {signedIn ? <a href="/" className="rounded-lg bg-white/10 px-3.5 py-2 text-sm hover:bg-white/15">Open dashboard</a> : <>
              <a href="/login" className="hidden px-3 py-2 text-sm text-white/70 hover:text-white sm:block">Sign in</a>
              <a href="/login?mode=signup" className="rounded-lg bg-gradient-to-r from-indigo-500 to-violet-600 px-3.5 py-2 text-sm font-medium">Start free</a>
            </>}
          </div>
        </div>
      </header>

      {/* hero */}
      <section className="relative">
        <div className="pointer-events-none absolute left-1/2 top-0 h-[480px] w-[880px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:pt-24">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70"><Sparkles className="h-3.5 w-3.5 text-indigo-300" />AI production studio for ASMR &amp; ambience channels</span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">From niche to a scheduled <span className="bg-gradient-to-r from-indigo-300 to-violet-400 bg-clip-text text-transparent">2-hour ASMR video</span>, on autopilot.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-white/60 sm:text-lg">AuraFlow plans, renders and publishes long-form ASMR videos for every channel you run, with multi-scene 4K visuals, layered soundscapes and originality checks built around YouTube&apos;s rules.</p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a href="/login?mode=signup" className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-6 py-3 text-sm font-semibold shadow-[0_0_40px_rgba(99,102,241,.45)] hover:brightness-110">Start free, no card needed <ArrowRight className="h-4 w-4" /></a>
            <a href="#how" className="rounded-xl border border-white/10 px-6 py-3 text-sm text-white/80 hover:bg-white/5">See how it works</a>
          </div>
          <div className="relative mx-auto mt-14 max-w-5xl">
            <div className="absolute -inset-px rounded-2xl bg-gradient-to-b from-indigo-500/40 to-transparent" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/dashboard.jpg" alt="AuraFlow dashboard showing channel projects, monetization progress and AI growth insights" width={1440} height={900} className="relative w-full rounded-2xl border border-white/10 shadow-2xl" />
          </div>
        </div>
      </section>

      {/* how */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight">One click, four stages</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-white/55">Every stage is visible live, with logs, so you always know what the agent is doing.</p>
        <div className="mt-12 grid gap-4 md:grid-cols-4">
          {STEPS.map((s, i) => (
            <div key={s.t} className="rounded-2xl border border-white/10 bg-card/70 p-5">
              <div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300"><s.i className="h-4 w-4" /></span><span className="font-mono text-xs text-white/35">0{i + 1}</span></div>
              <p className="mt-4 font-medium">{s.t}</p><p className="mt-1.5 text-sm leading-relaxed text-white/55">{s.d}</p>
            </div>
          ))}
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/studio.jpg" alt="1-Click Studio with niche presets, concept prompt and live pipeline" loading="lazy" className="w-full rounded-2xl border border-white/10" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/insights.jpg" alt="Growth Lab with AI growth insights based on YouTube Analytics" loading="lazy" className="w-full rounded-2xl border border-white/10" />
        </div>
      </section>

      {/* features */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Run a network of channels, not one video</h2>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.t} className="rounded-2xl border border-white/10 bg-card/70 p-6">
              <f.i className="h-5 w-5 text-indigo-300" /><p className="mt-4 font-medium">{f.t}</p><p className="mt-1.5 text-sm leading-relaxed text-white/55">{f.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* niches */}
      <section id="niches" className="mx-auto max-w-4xl scroll-mt-20 px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight">{NICHES.length} niches, ready to produce</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-white/55">Each niche tunes the visuals, audio mode (voice, native foley or soundscape) and metadata automatically. Search the full list:</p>
        <div className="mt-8"><NicheExplorer /></div>
      </section>

      {/* pricing */}
      <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Simple monthly pricing</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-white/55">Start free. Upgrade when your channels grow. AI provider usage (LLM, image/video, voice) is billed by those providers to your own keys.</p>
        <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => {
            const hot = p.id === "pro";
            return (
              <div key={p.id} className={`relative flex flex-col rounded-2xl border p-6 ${hot ? "border-indigo-500/60 bg-indigo-500/[.06] ring-1 ring-indigo-500/30" : "border-white/10 bg-card/70"}`}>
                {hot && <span className="absolute -top-3 left-6 rounded-full bg-gradient-to-r from-indigo-500 to-violet-600 px-2.5 py-0.5 text-[11px] font-medium">Most popular</span>}
                <p className="font-semibold">{p.name}</p><p className="mt-1 text-xs text-white/45">{p.tagline}</p>
                <p className="mt-5"><span className="text-4xl font-semibold">${p.priceUsd}</span><span className="text-sm text-white/40"> / month</span></p>
                <ul className="mt-5 flex-1 space-y-2.5 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2 text-white/70"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />{f}</li>)}</ul>
                <a href={`/login?mode=signup${p.id === "free" ? "" : `&plan=${p.id}`}`} className={`mt-6 rounded-xl py-2.5 text-center text-sm font-medium ${hot ? "bg-gradient-to-r from-indigo-500 to-violet-600" : "border border-white/10 hover:bg-white/5"}`}>{p.id === "free" ? "Start free" : `Start with ${p.name}`}</a>
              </div>
            );
          })}
        </div>
      </section>

      {/* faq */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-4 py-20">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Questions</h2>
        <div className="mt-10 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-xl border border-white/10 bg-card/70 px-5 py-4 open:bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">{f.q}<ChevronDown className="h-4 w-4 shrink-0 text-white/40 transition group-open:rotate-180" /></summary>
              <p className="mt-3 text-sm leading-relaxed text-white/60">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* final cta */}
      <section className="mx-auto max-w-4xl px-4 pb-24">
        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-600/25 via-card to-violet-700/20 p-10 text-center">
          <h2 className="text-2xl font-semibold sm:text-3xl">Your first long-form ASMR video, today</h2>
          <p className="mx-auto mt-3 max-w-lg text-white/60">Create a channel project, pick a niche and launch the pipeline. Free plan, no card required.</p>
          <a href="/login?mode=signup" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-white/90">Start free <ArrowRight className="h-4 w-4" /></a>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-xs text-white/40 sm:flex-row">
          <span className="flex items-center gap-2"><Waves className="h-3.5 w-3.5" />AuraFlow Studio</span>
          <span>Not affiliated with or endorsed by YouTube or Google.</span>
          <span className="flex gap-4"><a href="#pricing" className="hover:text-white">Pricing</a><a href="/terms" className="hover:text-white">Terms</a><a href="/privacy" className="hover:text-white">Privacy</a><a href="/login" className="hover:text-white">Sign in</a></span>
        </div>
      </footer>
    </div>
  );
}
