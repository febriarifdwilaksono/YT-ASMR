export type Status = "Monetized" | "Growing" | "Warming Up" | "Review Pending" | "Paused";
export interface Channel {
  id: string; name: string; handle: string; niche: string; color: string; status: Status;
  subs: number; watchHours: number; shortsViews90d: number; views28d: number; rpm: number; revenue28d: number;
  cadence: string; nextUpload: string; uploads: number; ctr: number; avd: string; risk: number; language: string; persona: string;
  /** set once real YouTube Analytics data has been synced */
  live?: boolean; lastSync?: number; syncError?: string; daily?: { d: string; v: number; subs: number; min?: number }[];
  /** video watermark, typed/uploaded by the user; empty = YouTube channel name / avatar */
  brandName?: string; brandLogo?: string;
}

export const WORKSPACES = [
  { id: "w1", name: "Studio Utama", plan: "Agency · 50 channels", members: 4 },
  { id: "w2", name: "Klien — Nusantara Media", plan: "Pro · 15 channels", members: 2 },
];

export const MEMBERS = [
  { name: "Kamu", role: "Owner", channels: 12, avatar: "K" },
  { name: "Rani", role: "Editor", channels: 5, avatar: "R" },
  { name: "Dimas", role: "Reviewer", channels: 8, avatar: "D" },
  { name: "Ayu", role: "Viewer", channels: 12, avatar: "A" },
];

const C = (o: Partial<Channel> & Pick<Channel, "id" | "name" | "niche">): Channel => ({
  handle: "@" + o.name.toLowerCase().replace(/[^a-z]/g, ""), color: "from-indigo-500 to-violet-600", status: "Growing",
  subs: 0, watchHours: 0, shortsViews90d: 0, views28d: 0, rpm: 0, revenue28d: 0, cadence: "Daily · 21:00 EST", nextUpload: "Today 21:00",
  uploads: 0, ctr: 0, avd: "0:00", risk: 10, language: "English (US)", persona: "No talking", ...o,
});

export const CHANNELS: Channel[] = [
  C({ id: "c1", name: "Velvet Rain Sleep", niche: "Rain and Thunderstorm Sounds", color: "from-sky-500 to-indigo-600", status: "Monetized", subs: 48210, watchHours: 61200, views28d: 912400, rpm: 9.8, revenue28d: 2140, uploads: 142, ctr: 7.4, avd: "38:12", risk: 8 }),
  C({ id: "c2", name: "Hearth & Hollow", niche: "Fireplace and Crackling Wood", color: "from-orange-500 to-rose-600", status: "Monetized", subs: 21950, watchHours: 18340, views28d: 401200, rpm: 11.2, revenue28d: 1080, uploads: 96, ctr: 6.9, avd: "44:05", risk: 12 }),
  C({ id: "c3", name: "Whisper Atelier", niche: "Ear-to-Ear Whispering", color: "from-pink-500 to-fuchsia-600", status: "Growing", subs: 812, watchHours: 2930, views28d: 64200, rpm: 0, uploads: 31, ctr: 5.8, avd: "21:40", risk: 22, persona: "Soft female voice (ElevenLabs)" }),
  C({ id: "c4", name: "Crisp Cut Lab", niche: "Kinetic Sand Cutting and Slicing", color: "from-amber-400 to-orange-600", status: "Growing", subs: 1640, watchHours: 1210, shortsViews90d: 7_420_000, views28d: 2_100_000, uploads: 58, ctr: 8.8, avd: "4:12", risk: 34, cadence: "3 Shorts/day + 1 long" }),
  C({ id: "c5", name: "Brew Theory", niche: "Coffee Making ASMR", color: "from-yellow-600 to-amber-800", status: "Review Pending", subs: 1104, watchHours: 4210, views28d: 88100, uploads: 44, ctr: 6.1, avd: "17:55", risk: 18 }),
  C({ id: "c6", name: "Restored Relics", niche: "Rusty Tool Restoration", color: "from-stone-400 to-zinc-700", status: "Growing", subs: 640, watchHours: 1870, views28d: 39800, uploads: 22, ctr: 9.1, avd: "12:20", risk: 15 }),
  C({ id: "c7", name: "Neon Drizzle", niche: "Cyberpunk City Rain Ambience", color: "from-cyan-400 to-purple-600", status: "Warming Up", subs: 112, watchHours: 240, views28d: 5200, uploads: 6, ctr: 4.2, avd: "26:31", risk: 9 }),
  C({ id: "c8", name: "Bowl & Breath", niche: "Tibetan Singing Bowls", color: "from-emerald-400 to-teal-700", status: "Growing", subs: 2310, watchHours: 3480, views28d: 71400, uploads: 39, ctr: 5.5, avd: "52:10", risk: 11 }),
  C({ id: "c9", name: "Tiny Kitchen Tales", niche: "Miniature Cooking ASMR", color: "from-lime-400 to-green-700", status: "Paused", subs: 3120, watchHours: 980, shortsViews90d: 3_100_000, views28d: 210000, uploads: 70, ctr: 7.7, avd: "3:40", risk: 61 }),
  C({ id: "c10", name: "Clinic of Calm", niche: "Cranial Nerve Exam Roleplay", color: "from-violet-400 to-indigo-700", status: "Warming Up", subs: 88, watchHours: 130, views28d: 2900, uploads: 4, ctr: 4.9, avd: "19:02", risk: 14, persona: "Calm doctor voice (ElevenLabs)" }),
];

export const QUEUE = [
  { id: "v1", ch: "c1", title: "Heavy Rain on a Tin Roof Cabin — 2 Hours of Deep Sleep", dur: "02:00:00", status: "Scheduled", when: "Today 21:00 EST", shorts: true, grad: "from-sky-700 to-slate-900" },
  { id: "v2", ch: "c2", title: "Crackling Fireplace in a Snowy Log Cabin | Cozy 2H Ambience", dur: "02:00:00", status: "Rendering", when: "62%", shorts: true, grad: "from-orange-700 to-stone-900" },
  { id: "v3", ch: "c3", title: "Ear-to-Ear Whispers That Melt Anxiety Away (Binaural)", dur: "01:00:00", status: "Private Draft", when: "Needs review", shorts: false, grad: "from-pink-700 to-purple-950" },
  { id: "v4", ch: "c4", title: "Most Satisfying Kinetic Sand Cutting — No Talking 1 Hour", dur: "01:00:00", status: "Published", when: "Yesterday", shorts: true, grad: "from-amber-600 to-rose-900" },
  { id: "v5", ch: "c8", title: "Tibetan Singing Bowls for Deep Healing Sleep — 432Hz", dur: "02:00:00", status: "Scheduled", when: "Tomorrow 21:00 EST", shorts: true, grad: "from-emerald-700 to-teal-950" },
  { id: "v6", ch: "c7", title: "Rainy Night in a Cyberpunk Apartment — Lo-Fi Ambience", dur: "02:00:00", status: "Published", when: "2 days ago", shorts: false, grad: "from-cyan-700 to-purple-950" },
  { id: "v7", ch: "c6", title: "Restoring a 1940s Rusty Hand Plane — Pure Sounds ASMR", dur: "00:42:10", status: "Scheduled", when: "Fri 18:00 EST", shorts: true, grad: "from-stone-600 to-zinc-900" },
];

export const LOGS = [
  "[21:02:11] director  → gemini-2.5-pro  · niche=Rain and Thunderstorm Sounds · scenes=4",
  "[21:02:19] director  ✓ JSON validated (schema v3) · SEO title 64 chars",
  "[21:02:20] flux-pro  → 4 keyframes 3840x2160 · seed=81273",
  "[21:04:52] veo-3.1   ✓ clip_1..4 8s each · locked tripod · loop-check PASS (SSIM 0.982)",
  "[21:05:03] 11labs    → continuous_bed[3] · random_triggers[5]",
  "[21:06:40] 11labs    … rendering bed_rain_heavy.wav (72%)",
  "[21:06:41] originality ✓ scene-diff 0.41 · audio-variance 0.37 · reused-content risk LOW",
];
