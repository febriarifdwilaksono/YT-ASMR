import { db } from "./db";
import { accessToken, G } from "./youtube";
import { notify } from "./notify";
import { computeInsights } from "./insights";
import type { Channel } from "@/lib/data";

/**
 * Pulls real numbers from the YouTube Data API + YouTube Analytics API for every connected channel.
 * Needs scopes youtube.readonly + yt-analytics.readonly (+ yt-analytics-monetary.readonly for revenue).
 */
type Row = Record<string, number | string>;
const day = (offset: number) => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10);

async function report(token: string, metrics: string, startDaysAgo: number, dimensions?: string): Promise<Row[]> {
  const q = new URLSearchParams({ ids: "channel==MINE", startDate: day(startDaysAgo), endDate: day(1), metrics, ...(dimensions ? { dimensions, sort: dimensions === "day" ? "day" : "" } : {}) });
  if (!q.get("sort")) q.delete("sort");
  const r = await fetch(`${G.yta}/reports?${q}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`Analytics ${r.status}: ${(await r.text()).slice(0, 160)}`);
  const d = await r.json();
  const cols: string[] = (d.columnHeaders || []).map((c: { name: string }) => c.name);
  return (d.rows || []).map((row: (number | string)[]) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
}
const num = (v: unknown) => Number(v) || 0;
const fmtDur = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export async function syncChannel(ws: string, channelId: string) {
  const s = await db.settings(ws);
  const creds = s.youtube[channelId];
  const ch = await db.channel(channelId);
  if (!ch || !creds?.refreshToken) throw new Error("Channel not connected to YouTube");
  try {
    const token = await accessToken(creds);
    const patch: Partial<Channel> = {};

    // 1) lifetime stats (Data API)
    const info = await fetch(`${G.yt}/channels?part=statistics,snippet&mine=true`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
    const st = info.items?.[0]?.statistics;
    if (!st) throw new Error("YouTube returned no channel for this account");
    patch.subs = num(st.subscriberCount);
    patch.uploads = num(st.videoCount);

    // 2) last 28 days, daily
    const daily = await report(token, "views,estimatedMinutesWatched,averageViewDuration,subscribersGained", 28, "day");
    const views28 = daily.reduce((a, r) => a + num(r.views), 0);
    patch.views28d = views28;
    patch.daily = daily.map((r) => ({ d: String(r.day), v: num(r.views), subs: num(r.subscribersGained), min: num(r.estimatedMinutesWatched) }));
    patch.avd = fmtDur(views28 ? daily.reduce((a, r) => a + num(r.averageViewDuration) * num(r.views), 0) / views28 : 0);

    // 3) YPP numbers: long-form watch hours (365d) and Shorts views (90d)
    const byType365 = await report(token, "estimatedMinutesWatched", 365, "creatorContentType");
    patch.watchHours = Math.round(byType365.filter((r) => r.creatorContentType !== "SHORTS").reduce((a, r) => a + num(r.estimatedMinutesWatched), 0) / 60);
    const byType90 = await report(token, "views", 90, "creatorContentType");
    patch.shortsViews90d = num(byType90.find((r) => r.creatorContentType === "SHORTS")?.views);

    // 4) optional: thumbnail CTR (not available on every channel/API version)
    try {
      const imp = await report(token, "videoThumbnailImpressions,videoThumbnailImpressionsClickRate", 28);
      if (imp[0]) patch.ctr = Math.round(num(imp[0].videoThumbnailImpressionsClickRate) * 1000) / 10;
    } catch { /* keep previous */ }

    // 5) optional: revenue (only monetized channels + monetary scope)
    let revenue = 0;
    try {
      const rev = await report(token, "estimatedRevenue", 28);
      revenue = num(rev[0]?.estimatedRevenue);
    } catch { /* not monetized or scope not granted */ }
    patch.revenue28d = Math.round(revenue);
    patch.rpm = views28 ? Math.round((revenue / views28) * 1000 * 100) / 100 : 0;

    if (!["Paused", "Review Pending"].includes(ch.status)) {
      patch.status = revenue > 0 ? "Monetized" : patch.subs >= 100 ? "Growing" : "Warming Up";
    }
    patch.live = true; patch.lastSync = Date.now(); patch.syncError = undefined;
    return await db.updateChannel(channelId, patch);
  } catch (e) {
    await db.updateChannel(channelId, { syncError: (e as Error).message, lastSync: Date.now() });
    await notify(ws, { kind: "sync.failed", key: `sync:${channelId}`, severity: "warning", dedupeHours: 24, link: "/?view=settings",
      title: `${ch.name}: YouTube sync failing`, body: `${(e as Error).message.slice(0, 300)}\nReconnect the channel in API & Settings → YouTube Accounts.` });
    throw e;
  }
}

export async function syncWorkspace(ws: string) {
  const [s, chans] = await Promise.all([db.settings(ws), db.channels(ws)]);
  const mine = new Set(chans.map((c) => c.id));
  const ids = Object.entries(s.youtube).filter(([id, y]) => y.refreshToken && mine.has(id)).map(([id]) => id);
  const results = await Promise.allSettled(ids.map((id) => syncChannel(ws, id)));
  await alertCriticalInsights(ws);
  return ids.map((id, i) => ({ id, ok: results[i].status === "fulfilled", error: results[i].status === "rejected" ? (results[i] as PromiseRejectedResult).reason.message : undefined }));
}

/** Background refresh every 6 hours for all workspaces (started on first API hit). */
const g = globalThis as unknown as { __ytaTimer?: NodeJS.Timeout };
export function ensureScheduler() {
  if (g.__ytaTimer || process.env.DISABLE_ANALYTICS_SYNC) return;
  const tick = () => db.workspaces().then((ws) => ws.forEach((w) => syncWorkspace(w.id).catch(() => {}))).catch(() => {});
  g.__ytaTimer = setInterval(tick, 6 * 3600e3);
  setTimeout(tick, 10e3);
}

/** Push Critical insights (and "eligible for YPP") once; the same insight is re-sent at most every 3 days (YPP: 7 days). */
export async function alertCriticalInsights(ws: string) {
  const crit = (await computeInsights(ws)).filter((i) => i.severity === "critical");
  for (const i of crit) {
    const ypp = i.id.endsWith(":ypp-ready");
    await notify(ws, { kind: ypp ? "ypp.ready" : "insight.critical", key: `insight:${i.id}`, severity: ypp ? "success" : "critical", dedupeHours: ypp ? 168 : 72,
      link: "/?view=growth", title: i.title, body: `${i.detail}\n${i.evidence.join(" · ")}` });
  }
  return crit.length;
}
