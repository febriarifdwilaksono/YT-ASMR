import { db, type Job } from "./db";
import { freshConcept } from "./concept";
import { kieCredits } from "./kie";
import { notify } from "./notify";

/** Channel fields used by Autopilot (stored on the channel via Settings → Channel Treatment). */
export type AutopilotChannel = { id: string; workspaceId: string; name: string; niche: string; autopilot?: boolean; autopilotAt?: number; autopilotPerDay?: number; requireReview?: boolean };

/** Credits needed before Autopilot starts another video (about one Hybrid video). Below this it pauses and notifies. */
const MIN_CREDITS = 60;
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * Autopilot: for every channel with it switched on, create up to `autopilotPerDay` videos per day (local time),
 * one at a time (never while that channel already has a job queued or running). Each video gets a fresh concept and
 * the settings of the channel's last video. Off by default, because every video costs kie.ai credits.
 * Returns the ids of the jobs it created.
 */
export async function autopilotTick(enqueue: () => void, stepNames: string[]) {
  const created: string[] = [];
  for (const ws of await db.workspaces()) {
    const channels = (await db.channels(ws.id)) as unknown as AutopilotChannel[];
    // only channels where the user switched Autopilot on in the current settings form (autopilotAt is set by that toggle);
    // an old "autopilot: true" saved by an earlier version of the form is ignored
    const on = channels.filter((c) => c.autopilot === true && typeof c.autopilotAt === "number");
    if (!on.length) continue;
    const jobs = await db.jobs(ws.id, 300);
    const s = await db.settings(ws.id);
    for (const ch of on) {
      const mine = jobs.filter((j) => j.channelId === ch.id);
      if (mine.some((j) => j.status === "queued" || j.status === "running")) continue;
      const auto = (j: Job) => j.source === "autopilot";
      const today = mine.filter((j) => j.createdAt >= startOfDay() && auto(j)).length;
      if (today >= Math.max(1, Math.min(6, ch.autopilotPerDay || 1))) continue;
      // a failed autopilot video blocks the next one until it is resumed or deleted (no endless paid retries)
      if (mine.some((j) => j.status === "error" && auto(j))) continue;
      // never pay for videos that won't reach YouTube
      if (s.previewMode || !s.youtube[ch.id]?.refreshToken) continue;
      if (s.kieKey) {
        const credits = await kieCredits(s.kieKey).catch(() => null);
        if (credits !== null && credits < MIN_CREDITS) {
          await notify(ws.id, { kind: "autopilot.paused", key: `autopilot:credits:${new Date().toDateString()}`, severity: "warning", dedupeHours: 24, link: "/?view=settings",
            title: "Autopilot paused: low kie.ai balance", body: `${credits.toFixed(0)} credits left (needs ${MIN_CREDITS}+ for the next video). Top up at kie.ai; Autopilot continues by itself.` });
          continue;
        }
      }
      const last = mine.find((j) => j.status === "done") ?? mine[0];
      const options: Job["options"] = last ? { ...last.options } : { durationMin: 120, scenes: 4, resolution: "1080p", shorts: true, publish: "schedule", visual: "hybrid", encoder: "auto" };
      if (ch.requireReview) options.publish = "draft";
      const { concept } = await freshConcept(ws.id, ch.niche, options.scenes, ch.id);
      const job: Job = {
        id: "job_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), workspaceId: ws.id, channelId: ch.id, niche: ch.niche, prompt: concept,
        options, source: "autopilot", status: "queued", steps: stepNames.map((name) => ({ name, state: "pending", progress: 0 })),
        logs: [`[${new Date().toTimeString().slice(0, 8)}] autopilot ➕ daily video ${today + 1}/${ch.autopilotPerDay || 1} for ${ch.name}`], cost: 0, createdAt: Date.now(), updatedAt: Date.now(),
      };
      await db.addJob(job);
      created.push(job.id);
    }
  }
  if (created.length) enqueue();
  return created;
}
