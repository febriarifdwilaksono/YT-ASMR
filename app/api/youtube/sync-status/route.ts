import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { accessToken, G } from "@/lib/server/youtube";
export const dynamic = "force-dynamic";

/**
 * POST → read the real state of every uploaded video from YouTube (privacy, schedule, deleted) and store it on the
 * jobs, so the Queue matches YouTube Studio even after changes made there (schedule moved, video deleted, published).
 * Read-only on YouTube (videos.list, 1 quota unit per 50 videos).
 */
export const POST = handle(async (req) => {
  const ws = await wsOf(req, "Editor");
  const s = await db.settings(ws);
  const jobs = (await db.jobs(ws, 1000)).filter((j) => j.output?.youtubeId);
  let updated = 0, missing = 0;
  for (const chId of Array.from(new Set(jobs.map((j) => j.channelId)))) {
    const creds = s.youtube[chId];
    if (!creds?.refreshToken) continue;
    const mine = jobs.filter((j) => j.channelId === chId);
    const tok = await accessToken(creds);
    for (let i = 0; i < mine.length; i += 50) {
      const batch = mine.slice(i, i + 50);
      const r = await fetch(`${G.yt}/videos?part=status&id=${batch.map((j) => encodeURIComponent(j.output!.youtubeId!)).join(",")}`, { headers: { Authorization: `Bearer ${tok}` } });
      if (!r.ok) throw new Error(`YouTube ${r.status}: ${(await r.text()).slice(0, 160)}`);
      const found = new Map<string, { privacyStatus: string; publishAt?: string }>(((await r.json()).items || []).map((v: { id: string; status: { privacyStatus: string; publishAt?: string } }) => [v.id, v.status]));
      for (const j of batch) {
        const st = found.get(j.output!.youtubeId!);
        const o = j.output!;
        const next = st
          ? { ...o, privacy: st.privacyStatus as "private" | "public" | "unlisted", publishAt: st.publishAt, youtubeDeleted: undefined }
          : { ...o, youtubeDeleted: true };
        if (JSON.stringify(next) !== JSON.stringify(o)) { j.output = next; await db.saveJob(j); updated++; }
        if (!st) missing++;
      }
    }
  }
  return json({ ok: true, checked: jobs.length, updated, missing });
});
