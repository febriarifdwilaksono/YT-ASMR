import { db, type Job } from "./db";
import { NICHES, findNiche } from "@/lib/niches";
import type { Channel } from "@/lib/data";

/**
 * Deterministic growth-insight rules over each channel's real data (YouTube Analytics daily series,
 * YPP counters, production history). Every insight cites the numbers it is based on, so it can be checked.
 */
export type Severity = "critical" | "warning" | "opportunity" | "info";
export interface Insight {
  id: string; channelId: string; channel: string; severity: Severity; score: number;
  title: string; detail: string; evidence: string[];
  action?: { label: string; kind: "studio" | "settings" | "connect" | "queue"; niche?: string; prompt?: string };
}

const SEV_RANK: Record<Severity, number> = { critical: 3, warning: 2, opportunity: 1, info: 0 };
const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(Math.round(n)));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Videos the channel is expected to publish per 14 days, parsed from its cadence text. */
function expectedPer14(cadence: string) {
  const c = cadence.toLowerCase();
  if (c.includes("3 shorts/day")) return 14;
  if (c.includes("daily")) return 14;
  if (c.includes("every 2 days")) return 7;
  const m = c.match(/(\d+)\s*[×x]\s*\/\s*week/); if (m) return Number(m[1]) * 2;
  return 7;
}

function channelInsights(c: Channel, jobs: Job[], connected: boolean): Insight[] {
  const out: Insight[] = [];
  const add = (key: string, i: Omit<Insight, "id" | "channelId" | "channel">) => out.push({ id: `${c.id}:${key}`, channelId: c.id, channel: c.name, ...i });
  const niche = findNiche(c.niche);
  const d = c.daily ?? [];

  // --- data availability -------------------------------------------------
  if (!connected) {
    add("connect", { severity: "info", score: 20, title: `${c.name}: connect YouTube for real insights`, detail: "Trend, YPP-date and RPM insights need YouTube Analytics data for this channel.", evidence: ["No YouTube connection"], action: { label: "Connect", kind: "connect" } });
  } else if (c.syncError) {
    add("syncerr", { severity: "warning", score: 55, title: `${c.name}: YouTube sync is failing`, detail: "Stats on the dashboard are stale until this is fixed. Reconnect the channel to refresh its Google permissions.", evidence: [c.syncError.slice(0, 120)], action: { label: "Reconnect", kind: "connect" } });
  }

  // --- view trend (7d vs previous 7d) -----------------------------------
  if (d.length >= 14) {
    const last7 = sum(d.slice(-7).map((x) => x.v)), prev7 = sum(d.slice(-14, -7).map((x) => x.v));
    const ch = prev7 ? (last7 - prev7) / prev7 : 0;
    if (prev7 > 200 && ch <= -0.2) {
      add("drop", { severity: ch <= -0.4 ? "critical" : "warning", score: 70 + Math.min(25, Math.abs(ch) * 50),
        title: `${c.name}: views down ${Math.round(-ch * 100)}% this week`,
        detail: "Check the last 2 uploads for a weak title/thumbnail or a niche drift. Publishing a fresh angle in the same niche usually recovers browse traffic fastest.",
        evidence: [`last 7d: ${fmt(last7)} views`, `previous 7d: ${fmt(prev7)} views`],
        action: { label: "Make a fresh-angle video", kind: "studio", niche: c.niche, prompt: `A fresh visual angle on ${c.niche}: new location, new lighting mood, distinct from the last uploads.` } });
    } else if (prev7 > 200 && ch >= 0.25) {
      add("surge", { severity: "opportunity", score: 60 + Math.min(25, ch * 30),
        title: `${c.name}: views up ${Math.round(ch * 100)}%, ride the momentum`,
        detail: "The algorithm is testing this channel with a wider audience. Publish a follow-up in the same style within 48 hours to compound it.",
        evidence: [`last 7d: ${fmt(last7)} views`, `previous 7d: ${fmt(prev7)} views`],
        action: { label: "Create follow-up", kind: "studio", niche: c.niche } });
    }
    // best weekday (needs ≥ 2 full weeks)
    const byDay = Array(7).fill(0), cnt = Array(7).fill(0);
    d.forEach((x) => { const wd = new Date(x.d + "T12:00:00Z").getUTCDay(); byDay[wd] += x.v; cnt[wd]++; });
    const avg = byDay.map((v, i) => (cnt[i] ? v / cnt[i] : 0));
    const best = avg.indexOf(Math.max(...avg)), mean = sum(avg) / 7;
    if (mean > 0 && avg[best] > mean * 1.2) {
      add("weekday", { severity: "info", score: 25, title: `${c.name}: ${WEEKDAYS[best]} is the strongest day`,
        detail: `Viewing peaks on ${WEEKDAYS[best]}s. Schedule premieres for the evening before so the video is indexed by peak time.`,
        evidence: [`${WEEKDAYS[best]} avg ${fmt(avg[best])} views vs overall ${fmt(mean)}/day`] });
    }
  }

  // --- YPP projection (live data only: sample numbers must never trigger "apply now") ---
  if (c.live && c.status !== "Monetized") {
    const subsPerDay = d.length >= 7 ? sum(d.slice(-14).map((x) => x.subs)) / Math.min(14, d.length) : 0;
    const minPerDay = d.length >= 7 && d.some((x) => x.min) ? sum(d.slice(-14).map((x) => x.min || 0)) / Math.min(14, d.length) : 0;
    const needSubs = Math.max(0, 1000 - c.subs), needHours = Math.max(0, 4000 - c.watchHours), needShorts = Math.max(0, 1e7 - c.shortsViews90d);
    const daysSubs = needSubs === 0 ? 0 : subsPerDay > 0 ? needSubs / subsPerDay : Infinity;
    const daysHours = needHours === 0 ? 0 : minPerDay > 0 ? (needHours * 60) / minPerDay : Infinity;
    const eta = Math.max(daysSubs, daysHours);
    const ev = [`${fmt(c.subs)}/1K subs${subsPerDay ? ` (+${subsPerDay.toFixed(1)}/day)` : ""}`, `${fmt(c.watchHours)}/4K watch hours${minPerDay ? ` (+${(minPerDay / 60).toFixed(0)} h/day)` : ""}`];
    if (needSubs === 0 && needHours === 0) {
      add("ypp-ready", { severity: "critical", score: 99, title: `${c.name}: eligible for YPP, apply now`, detail: "Both thresholds are met. Apply in YouTube Studio → Earn. Review takes about a month, so keep uploading consistently and avoid reused content meanwhile.", evidence: ev });
    } else if (Number.isFinite(eta) && d.length >= 7) {
      const date = new Date(Date.now() + eta * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
      const bottleneck = daysSubs >= daysHours ? "subscribers" : "watch hours";
      add("ypp-eta", { severity: eta < 45 ? "opportunity" : "info", score: eta < 45 ? 75 : 40,
        title: `${c.name}: on pace for YPP around ${date}`,
        detail: `At the current 14-day pace the bottleneck is ${bottleneck} (~${Math.ceil(eta)} days). ${bottleneck === "watch hours" ? "Longer sessions help most: 2-hour uploads and playlists of similar videos." : "Add a subscribe prompt in the description and pin a comment; Shorts linked to the long video bring subscribers faster."}`,
        evidence: ev });
    } else if (d.length >= 7) {
      add("ypp-stall", { severity: "warning", score: 50, title: `${c.name}: no measurable growth toward YPP`, detail: "Neither subscribers nor watch time grew over the last 14 days. Consider a niche pivot within the same category or a stronger thumbnail style.", evidence: ev, action: { label: "Open channel settings", kind: "settings" } });
    }
    if (c.shortsViews90d > 1e6 && needSubs > 0) {
      add("shorts-path", { severity: "opportunity", score: 45, title: `${c.name}: Shorts path is ${Math.round((c.shortsViews90d / 1e7) * 100)}% done`,
        detail: `${fmt(needShorts)} more Shorts views in 90 days unlocks YPP without watch hours. Keep the 3 Shorts/day funnel running.`, evidence: [`${fmt(c.shortsViews90d)}/10M Shorts views (90d)`] });
    }
  }

  // --- policy / originality ---------------------------------------------
  if (c.risk >= 30) {
    add("risk", { severity: c.risk >= 50 ? "critical" : "warning", score: 80 + c.risk / 5,
      title: `${c.name}: reused-content risk ${c.risk}%`,
      detail: "YouTube can refuse or remove monetization for repetitive / mass-produced content. Use 6 distinct scenes, vary the soundscape layers and add a human-made element (intro, voice note, custom thumbnail).",
      evidence: [`originality risk score ${c.risk}%`], action: { label: "Regenerate with 6 scenes", kind: "studio", niche: c.niche } });
  }

  // --- packaging --------------------------------------------------------
  if (c.live && c.ctr > 0 && c.ctr < 4 && c.views28d > 1000) {
    add("ctr", { severity: "warning", score: 58, title: `${c.name}: CTR ${c.ctr}% is below the 4–6% ASMR norm`,
      detail: "Test a high-contrast warm-vs-cool thumbnail with one clear focal point, and put the outcome (sleep, focus) in the first 40 characters of the title.",
      evidence: [`CTR ${c.ctr}% over 28 days`, `${fmt(c.views28d)} views`] });
  }

  // --- consistency ------------------------------------------------------
  const made = jobs.filter((j) => j.channelId === c.id && j.status === "done" && j.createdAt > Date.now() - 14 * 864e5).length;
  const exp = expectedPer14(c.cadence);
  if (c.status !== "Paused" && made < exp / 2) {
    add("cadence", { severity: made === 0 ? "warning" : "info", score: made === 0 ? 52 : 30,
      title: `${c.name}: ${made}/${exp} planned videos produced in 14 days`,
      detail: "Consistent uploads are one of the strongest signals for a new channel. Queue a batch so the scheduler never runs dry.",
      evidence: [`cadence: ${c.cadence}`, `${made} finished jobs in the last 14 days`], action: { label: "Produce now", kind: "studio", niche: c.niche } });
  }

  // --- revenue / niche expansion ----------------------------------------
  if (c.live && c.status === "Monetized" && niche && c.rpm > 0 && c.rpm < niche.rpm[0]) {
    add("rpm", { severity: "info", score: 35, title: `${c.name}: RPM $${c.rpm} is under the niche range`,
      detail: `Typical ${niche.category} RPM is roughly $${niche.rpm[0]}–${niche.rpm[1]} (rough estimate). Longer videos allow more mid-rolls, and targeting US/UK audiences raises RPM.`,
      evidence: [`RPM $${c.rpm}`, `${fmt(c.views28d)} views / 28d`] });
  }
  if (c.live && c.status === "Monetized" && niche) {
    // only suggest spin-offs that are easier than the current niche; otherwise say nothing
    const order = { Low: 0, Medium: 1, High: 2 };
    const sib = NICHES.filter((n) => n.category === niche.category && n.name !== niche.name && order[n.competition] < Math.max(1, order[niche.competition]))
      .sort((a, b) => order[a.competition] - order[b.competition] || b.rpm[1] - a.rpm[1])[0];
    if (sib) add("expand", { severity: "opportunity", score: 42, title: `${c.name}: test "${sib.name}" as a spin-off`,
      detail: `The channel is monetized; a related ${sib.competition.toLowerCase()}-competition niche in ${niche.category} can reuse the same audience without repeating content.`,
      evidence: [`current niche: ${c.niche}`, `${sib.name}: est. RPM $${sib.rpm[0]}–${sib.rpm[1]}, ${sib.competition} competition`],
      action: { label: "Create spin-off", kind: "studio", niche: sib.name } });
  }
  return out;
}

export async function computeInsights(ws: string) {
  const [s, jobs, channels] = await Promise.all([db.settings(ws), db.jobs(ws, 500), db.channels(ws)]);
  const dismissed = new Set(s.dismissedInsights ?? []);
  const all = channels.flatMap((c) => channelInsights(c, jobs, !!s.youtube[c.id]?.refreshToken));
  // Same problem on many channels → one combined card instead of N copies.
  const conn = all.filter((i) => i.id.endsWith(":connect"));
  const cad = all.filter((i) => i.id.endsWith(":cadence"));
  const rest = all.filter((i) => !i.id.endsWith(":connect") && !(cad.length >= 3 && i.id.endsWith(":cadence")));
  if (conn.length) rest.push({ id: "ws:connect", channelId: "", channel: "Workspace", severity: "info", score: 22, title: `${conn.length} channel(s) not connected to YouTube`, detail: "Trend, YPP-date and revenue insights need YouTube Analytics. Until then these channels only get production and policy checks.", evidence: conn.map((c) => c.channel).slice(0, 8), action: { label: "Connect channels", kind: "connect" } });
  if (cad.length >= 3) {
    const zero = cad.filter((i) => i.severity === "warning").length;
    rest.push({ id: "ws:cadence", channelId: "", channel: "Workspace", severity: zero ? "warning" : "info", score: zero ? 60 : 30,
      title: `${cad.length} channels are behind their upload schedule`,
      detail: "Consistent uploads are one of the strongest growth signals for new channels. Batch-produce a week of videos per channel so the scheduler never runs dry.",
      evidence: cad.map((i) => `${i.channel}: ${i.title.split(": ")[1].split(" planned")[0]}`).slice(0, 8), action: { label: "Open Studio", kind: "studio" } });
  }
  return rest.filter((i) => !dismissed.has(i.id)).sort((a, b) => SEV_RANK[b.severity] - SEV_RANK[a.severity] || b.score - a.score);
}

/** Optional: 3–4 sentence weekly brief written by the workspace's LLM, cached 6h. */
const g = globalThis as unknown as { __brief?: Map<string, { at: number; text: string }> };
const cache = (g.__brief ||= new Map());
export async function weeklyBrief(ws: string, insights: Insight[]) {
  const s = await db.settings(ws);
  if (!s.geminiKey && !s.openaiKey) return null;
  const key = ws + ":" + insights.map((i) => i.id).join(",");
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.text;
  const prompt = `You are a YouTube growth strategist for an ASMR channel network. Write a 3-4 sentence weekly brief in plain English for the owner: what matters most this week and the 2 concrete actions to take first. Use only these facts, do not invent numbers:\n${JSON.stringify(insights.slice(0, 12).map((i) => ({ channel: i.channel, severity: i.severity, title: i.title, evidence: i.evidence })))}`;
  try {
    let text = "";
    if (s.geminiKey) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${s.llmModel.startsWith("gemini") ? s.llmModel : "gemini-2.5-flash"}:generateContent?key=${s.geminiKey}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }] }) });
      text = (await r.json()).candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } else {
      const r = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.openaiKey}` }, body: JSON.stringify({ model: s.llmModel.startsWith("gemini") ? "gpt-4.1-mini" : s.llmModel, messages: [{ role: "user", content: prompt }] }) });
      text = (await r.json()).choices?.[0]?.message?.content ?? "";
    }
    if (text) cache.set(key, { at: Date.now(), text: text.trim() });
    return text.trim() || null;
  } catch { return null; }
}
