import fs from "fs";
import path from "path";
import os from "os";
import { db, type Job } from "./db";
import { direct } from "./director";
import { makeKeyframe, makeClip, makeSfx, makeWhisper } from "./media";
import { kieMedia } from "./media-kie";
import { findNiche } from "@/lib/niches";
import { render } from "./render";
import { upload, nextPrimeTime } from "./youtube";
import { notify } from "./notify";
import { billingEnabled, effectivePlan } from "./billing";
import { LOCAL_DIR, storageKind, putFile, keyFor } from "./storage";

export const STEP_NAMES = ["AI Director (JSON & SEO)", "Keyframes & Video Clips", "ElevenLabs Audio", "FFmpeg Stitching & Loudness", "Originality Check & Upload"];

const WORK = path.join(process.cwd(), "data", "work");
const OUT = LOCAL_DIR;
const MAX_PARALLEL = Number(process.env.MAX_PARALLEL_JOBS || 2);
const WORKER_ID = `${os.hostname()}:${process.pid}`;
const STALE_MS = 15 * 60e3; // a running job with no heartbeat for 15 min is considered dead
const g = globalThis as unknown as { __running?: Set<string>; __pumping?: boolean; __worker?: NodeJS.Timeout };
const running = (g.__running ||= new Set());

/**
 * Jobs live in the database. Any server with RUN_WORKER != "0" claims queued jobs atomically
 * (Postgres: FOR UPDATE SKIP LOCKED), so web servers and dedicated render machines can share one queue.
 */
export function enqueue() { ensureWorker(); pump(); }

export function ensureWorker() {
  if (g.__worker || process.env.RUN_WORKER === "0") return;
  let ticks = 0;
  g.__worker = setInterval(() => {
    pump();
    if (ticks++ % 20 === 0) db.failStaleJobs(STALE_MS).catch(() => {});
  }, 3000);
}

/**
 * Per-plan fairness: a workspace already running its plan's parallelJobs is skipped (its jobs wait, others proceed),
 * and paid Pro/Agency workspaces are served first. Billing off → no limits, plain FIFO.
 * Note: across several servers the limit is best-effort (two workers may claim at the same instant).
 */
async function queuePolicy() {
  if (!billingEnabled()) return {};
  const [running, queued] = await Promise.all([db.runningCounts(), db.queuedWorkspaces()]);
  const excludeWorkspaces: string[] = [], priorityWorkspaces: string[] = [];
  for (const ws of queued) {
    const { plan } = await effectivePlan(ws);
    if ((running[ws] || 0) >= plan.limits.parallelJobs) excludeWorkspaces.push(ws);
    if (plan.id === "pro" || plan.id === "agency") priorityWorkspaces.push(ws);
  }
  return { excludeWorkspaces, priorityWorkspaces };
}

async function pump() {
  if (g.__pumping || process.env.RUN_WORKER === "0") return;
  g.__pumping = true;
  try {
    while (running.size < MAX_PARALLEL) {
      const job = await db.claimJob(WORKER_ID, await queuePolicy());
      if (!job) break;
      running.add(job.id);
      execute(job).finally(() => { running.delete(job.id); pump(); });
    }
  } catch (e) { console.error("[worker] claim failed:", (e as Error).message); }
  finally { g.__pumping = false; }
}

async function execute(job: Job) {
  const id = job.id;
  const ch = (await db.channel(job.channelId))!;
  const s = await db.settings(job.workspaceId);
  const dir = path.join(WORK, id);
  fs.mkdirSync(dir, { recursive: true });

  // Throttled persistence: progress/log updates are frequent, write at most once per second.
  let last = 0, pending: NodeJS.Timeout | null = null;
  const persist = (force = false) => {
    const now = Date.now();
    if (pending) { clearTimeout(pending); pending = null; }
    if (force || now - last > 1000) { last = now; return db.saveJob(job).catch((e) => console.error("[worker] save failed:", e.message)); }
    pending = setTimeout(() => persist(true), 1000 - (now - last));
  };
  const heartbeat = setInterval(() => persist(true), 60e3); // keeps long 4K ffmpeg steps from looking dead

  const log = (m: string) => { job.logs.push(`[${new Date().toTimeString().slice(0, 8)}] ${m}`); if (job.logs.length > 400) job.logs.shift(); persist(); };
  const step = (i: number, state: Job["steps"][number]["state"], progress?: number) => { job.steps[i].state = state; if (progress !== undefined) job.steps[i].progress = Math.round(progress); persist(); };
  const prog = (i: number) => (p: number) => step(i, "running", p);

  job.status = "running"; log(`worker    ▶ ${WORKER_ID} picked up job`);
  // Preview mode renders minutes as seconds at 720p so you can test the whole chain in ~1 minute.
  const preview = s.previewMode;
  const secPerMin = preview ? 6 / (job.options.durationMin / job.options.scenes) : 60;
  const [W, H] = preview ? [1280, 720] : job.options.resolution === "4k" ? [3840, 2160] : [1920, 1080];
  let cur = 0;

  try {
    // 1. Director
    step(cur, "running", 10);
    const bp = await direct({ niche: job.niche, prompt: job.prompt, scenes: job.options.scenes, duration: job.options.durationMin, language: ch.language, brand: (ch as { brandGuide?: string }).brandGuide }, s, log, (usd) => { job.cost += usd; });
    job.blueprint = bp;
    log(`director  ✓ blueprint: ${bp.visual_scenes.length} scenes · "${bp.youtube_seo_packaging.title}"`);
    step(cur, "done", 100);

    // 2. Visuals
    cur = 1; step(cur, "running", 0);
    const kie = s.kieKey ? kieMedia(s.kieKey, s.kieModels, s.kiePrices, log, (usd) => { job.cost += usd; }, { metaKey: s.metaKey, workspaceId: job.workspaceId, jobId: job.id }) : null;
    log(`visuals   → ${kie ? kie.describe() : s.falKey ? s.imageModel + " + " + s.videoModel : "offline stand-in clips (no kie.ai / fal.ai key)"}`);
    const clips: string[] = [];
    for (const [i, sc] of bp.visual_scenes.entries()) {
      if (kie) {
        const key = await kie.keyframe(sc.image_prompt_flux, i, dir);
        clips.push(await kie.clip(sc.video_motion_prompt, key.url, i, dir));
      } else {
        const key = await makeKeyframe(sc.image_prompt_flux, i, dir, s.falKey, s.imageModel, log);
        clips.push(await makeClip(sc.video_motion_prompt, key, i, dir, s.falKey, s.videoModel, log));
        job.cost += s.falKey ? 0.06 + 0.45 : 0;
      }
      prog(cur)(((i + 1) / bp.visual_scenes.length) * 100);
      log(`visuals   ✓ scene ${i + 1} clip ready`);
    }
    step(cur, "done", 100);

    // 3. Audio
    cur = 2; step(cur, "running", 0);
    const aa = bp.audio_architecture;
    const total = aa.continuous_bed.length + aa.random_triggers.length;
    const beds = [], triggers = [];
    for (const [i, b] of aa.continuous_bed.entries()) {
      // music niches (lullaby, piano, singing bowls…) get a real instrumental track as the first bed on kie.ai
      const music = kie && i === 0 && findNiche(job.niche)?.category === "Sound Healing & Music";
      const musicPrompt = b.elevenlabs_sfx_prompt.replace(/,?\s*(no music|ambience|stereo|high fidelity)\b/gi, "").replace(/\s*,\s*,/g, ",").trim();
      const file = music ? await kie!.music(`${musicPrompt}. Slow, calm instrumental for sleep and meditation, no vocals.`, dir)
        : kie ? await kie.sound(b.elevenlabs_sfx_prompt, 22, `bed_${i}`, dir) : await makeSfx(b.elevenlabs_sfx_prompt, 22, `bed_${i}`, dir, s.elevenKey, "bed");
      beds.push({ file, db: b.volume_db });
      prog(cur)(((i + 1) / total) * 90); log(`11labs    ✓ bed "${b.layer_name}"`);
    }
    for (const [i, t] of aa.random_triggers.entries()) {
      triggers.push({ file: kie ? await kie.sound(t.elevenlabs_sfx_prompt, 5, `trig_${i}`, dir) : await makeSfx(t.elevenlabs_sfx_prompt, 5, `trig_${i}`, dir, s.elevenKey, "trigger"), db: t.volume_db,
        min: preview ? 3 : t.min_interval_seconds, max: preview ? 8 : t.max_interval_seconds, pan: t.stereo_pan_random });
      prog(cur)(((aa.continuous_bed.length + i + 1) / total) * 90); log(`11labs    ✓ trigger "${t.trigger_name}"`);
    }
    const whisper = aa.whisper_script.enabled ? await makeWhisper(aa.whisper_script.text, dir, s.elevenKey) : null;
    if (aa.whisper_script.enabled) log(whisper ? "11labs    ✓ whisper voice-over" : "11labs    ⚠ whisper skipped (no key)");
    if (!kie) job.cost += s.elevenKey ? 0.02 * total : 0;
    step(cur, "done", 100);

    // 4. Render
    cur = 3; step(cur, "running", 0);
    const r = await render({
      dir, outDir: OUT, jobId: id, width: W, height: H, fps: 24, shorts: job.options.shorts, shortsSeconds: preview ? 8 : 45, whisper,
      scenes: bp.visual_scenes.map((sc, i) => ({ clip: clips[i], seconds: Math.round(sc.duration_minutes * secPerMin) })),
      beds, triggers,
    }, log, (p) => prog(cur)(storageKind() === "s3" ? p * 0.85 : p));
    job.output = { video: `/api/renders/${id}.mp4`, thumbnail: `/api/renders/${id}.jpg`, shorts: r.shorts.map((f) => `/api/renders/${path.basename(f)}`), storage: "local" };
    const files = [r.final, r.thumb, ...r.shorts];
    if (storageKind() === "s3") {
      // push outputs to the shared bucket so any web server can serve them
      const keys: Record<string, string> = {}; let bytes = 0;
      for (const [k, f] of files.entries()) {
        const key = keyFor(job.workspaceId, id, f);
        const t0 = Date.now();
        const res = await putFile(f, key, (pct) => prog(cur)(85 + ((k + pct / 100) / files.length) * 15));
        keys[path.basename(f)] = key; bytes += res.size;
        log(`storage   ✓ ${path.basename(f)} → s3://${process.env.S3_BUCKET}/${key} (${(res.size / 1048576).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      }
      job.output = { ...job.output, storage: "s3", keys, bytes };
    }
    log(`ffmpeg    ✓ final ${r.total}s ${W}x${H} → ${job.output.video}`);
    step(cur, "done", 100);

    // 5. Originality + upload
    cur = 4; step(cur, "running", 10);
    const recent = (await db.jobs(job.workspaceId, 50)).filter((j) => j.channelId === job.channelId && j.id !== id && j.blueprint).slice(0, 10);
    const sameTitle = recent.some((j) => (j.blueprint as typeof bp).youtube_seo_packaging.title === bp.youtube_seo_packaging.title);
    const risk = Math.min(100, (bp.visual_scenes.length < 4 ? 30 : 5) + (sameTitle ? 40 : 0) + (aa.random_triggers.length === 0 ? 20 : 0));
    log(`originality ${risk < 30 ? "✓" : "⚠"} reused-content risk ${risk}% (${risk < 30 ? "LOW" : "REVIEW"})`);
    const seo = bp.youtube_seo_packaging;
    const needsReview = risk >= 30 || job.options.publish === "draft";
    const videoId = preview ? (log("youtube   ⚠ preview mode → upload skipped"), null) : await upload({
      creds: s.youtube[ch.id] ?? {}, file: r.final, thumb: r.thumb, title: seo.title, description: seo.description, tags: seo.tags,
      publishAt: needsReview ? undefined : nextPrimeTime(), synthetic: true, categoryId: "24", language: ch.language.startsWith("English") ? "en" : undefined,
    }, log, prog(cur));
    if (videoId) job.output.youtubeId = videoId;
    step(cur, "done", 100);

    job.status = "done";
    await db.updateChannel(ch.id, { uploads: ch.uploads + 1, risk });
    log(`done      ✓ total est. cost $${job.cost.toFixed(2)}`);
    const title = (job.blueprint as { youtube_seo_packaging?: { title: string } })?.youtube_seo_packaging?.title || job.niche;
    notify(job.workspaceId, { kind: "job.done", key: `job:${id}`, severity: "success", link: "/?view=queue",
      title: `${ch.name}: video ready`,
      body: `"${title}"\n${job.output?.youtubeId ? `Uploaded to YouTube (${job.output.youtubeId})${risk >= 30 || job.options.publish === "draft" ? " as a private draft, needs review" : ", scheduled for prime time"}.` : "Rendered and saved. Not uploaded (preview mode or channel not connected)."}` });
    if (!process.env.KEEP_WORK_FILES) fs.rmSync(dir, { recursive: true, force: true });
    // the bucket now holds the outputs; free this machine's disk (YouTube upload already used the local file)
    if (job.output?.storage === "s3" && !process.env.KEEP_LOCAL_RENDERS) {
      for (const f of files) fs.rmSync(f, { force: true });
      log("storage   ✓ local copies removed (bucket is the source of truth)");
    }
  } catch (e) {
    job.status = "error"; job.error = (e as Error).message;
    notify(job.workspaceId, { kind: "job.error", key: `job:${id}:error`, severity: "critical", link: "/?view=queue",
      title: `${ch.name}: render failed at "${job.steps[cur]?.name}"`, body: job.error.slice(0, 400) });
    step(cur, "error");
    log(`error     ✗ ${job.error}`);
  }
  clearInterval(heartbeat);
  await persist(true);
}
