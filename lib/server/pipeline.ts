import fs from "fs";
import path from "path";
import os from "os";
import { db, type Job } from "./db";
import { direct } from "./director";
import { makeKeyframe, makeClip, makeSfx, makeWhisper, stillToLoop, seamlessLoop, masterBlock, ffmpeg } from "./media";
import { composeThumbnail, hookLines, subLine, bestFrame } from "./thumbnail";
import { fetchLogo } from "./brand";
import { kieMedia } from "./media-kie";
import { findNiche } from "@/lib/niches";
import { render } from "./render";
import { upload, nextPrimeTime, accessToken } from "./youtube";
import { kieCredits, ownImageMotion } from "./kie";
import { CREDITS_PER_USD } from "@/lib/kie-catalog";
import { notify } from "./notify";
import { billingEnabled, effectivePlan } from "./billing";
import { LOCAL_DIR, storageKind, putFile, keyFor } from "./storage";
import { uploadPath, kindOf } from "./uploads";
import { enhanceSoundPrompt, profileFor, masterFor, capSoundLayers, soundLayerCount } from "@/lib/sound-design";
import { runAsJob, checkStop, StopError, stopRequestedHere } from "./job-context";
import { autopilotTick } from "./autopilot";
import { diskSpace, renderNeedBytes, gb } from "./disk";
import { withChapters } from "@/lib/youtube-meta";
import { mostSimilar } from "@/lib/similar";

export const STEP_NAMES = ["AI Director (JSON & SEO)", "Keyframes & Video Clips", "AI Sound Design", "Render & Loudness (-14 LUFS)", "Originality Check & Upload"];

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
  // jobs this machine was running before a restart continue automatically from their checkpoint
  db.requeueOrphans(os.hostname(), WORKER_ID).then((ids) => { if (ids.length) { console.log(`[worker] re-queued after restart: ${ids.join(", ")}`); pump(); } }).catch((e) => console.error("[worker] requeue failed:", e.message));
  let ticks = 0;
  g.__worker = setInterval(() => {
    pump();
    if (ticks++ % 20 === 0) db.failStaleJobs(STALE_MS).catch(() => {});
    // Autopilot (channels that switched it on): check every ~5 minutes for the next daily video
    if (ticks % 100 === 1) autopilotTick(() => pump(), STEP_NAMES).then((ids) => { if (ids.length) console.log(`[autopilot] queued ${ids.join(", ")}`); }).catch((e) => console.error("[autopilot]", e.message));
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
      runAsJob(job.id, () => execute(job)).catch((e) => console.error("[worker]", job.id, e)).finally(() => { running.delete(job.id); pump(); });
    }
  } catch (e) { console.error("[worker] claim failed:", (e as Error).message); }
  finally { g.__pumping = false; }
}

async function execute(job: Job) {
  const id = job.id;
  const chOrNull = await db.channel(job.channelId);
  if (!chOrNull) { job.status = "error"; job.error = "The channel of this job was deleted. Delete the job, or recreate the channel and duplicate it."; job.updatedAt = Date.now(); await db.saveJob(job); return; }
  const ch = chOrNull;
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
  const timing = (job.timing ||= {});
  const step = (i: number, state: Job["steps"][number]["state"], progress?: number) => {
    const prev = job.steps[i].state; job.steps[i].state = state; if (progress !== undefined) job.steps[i].progress = Math.round(progress);
    const t = (timing[i] ||= {});
    if (state === "running" && prev !== "running" && prev !== "done") t.start = Date.now(); // a reused (already done) step keeps its time
    if (state === "done" && prev !== "done") t.end = Date.now();
    persist();
  };
  const prog = (i: number) => (p: number) => step(i, "running", p);
  // real kie.ai spend of this run = balance before − balance after (one job renders at a time, so it is attributable)
  const recordCredits = async () => {
    if (creditsAtStart === null || !s.kieKey) return;
    const c1 = await kieCredits(s.kieKey).catch(() => null);
    if (c1 === null || c1 > creditsAtStart) return;
    job.kieCreditsUsed = (job.kieCreditsUsed || 0) + (creditsAtStart - c1);
    log(`kie       ✓ this run used ${(creditsAtStart - c1).toFixed(1)} credits ($${((creditsAtStart - c1) / CREDITS_PER_USD).toFixed(2)}) · balance ${c1.toFixed(1)}`);
    creditsAtStart = null;
  };

  job.status = "running"; job.stopRequested = false; log(`worker    ▶ ${WORKER_ID} picked up job`);
  // Resume: anything already produced (blueprint, files in data/work/<id>, rendered output, upload) is reused, not paid for again.
  const ck = (job.checkpoint ||= {});
  const have = (f: string) => fs.existsSync(f) && fs.statSync(f).size > 0;
  const reuse = <T,>(label: string, v: T) => { log(`resume    ↻ reusing ${label} (no new API call)`); return v; };
  if (job.resumes) log(`resume    ▶ attempt ${job.resumes + 1}: finished steps and files are kept`);
  // Preview mode renders minutes as seconds at 720p so you can test the whole chain in ~1 minute.
  const preview = s.previewMode;
  const secPerMin = preview ? 6 / (job.options.durationMin / job.options.scenes) : 60;
  const [W, H] = preview ? [1280, 720] : job.options.resolution === "4k" ? [3840, 2160] : [1920, 1080];
  let cur = 0;
  let creditsAtStart: number | null = null;

  try {
    // 0. Pre-flight: catch problems before anything is paid for
    if (s.kieKey && !job.output?.youtubeId) {
      const c0 = await kieCredits(s.kieKey).catch(() => null);
      if (c0 !== null) {
        creditsAtStart = c0;
        log(`kie       ✓ balance ${c0.toFixed(1)} credits ($${(c0 / CREDITS_PER_USD).toFixed(2)})`);
        if (c0 < 15 && !ck.render) throw new Error(`kie.ai balance is almost empty (${c0.toFixed(1)} credits). Top up at kie.ai, then press Resume.`);
      }
    }
    const creds = s.youtube[ch.id];
    if (!s.previewMode && creds?.refreshToken && !job.output?.youtubeId) {
      try { await accessToken(creds); }
      catch (e) { throw new Error(`YouTube connection of "${ch.name}" no longer works (${(e as Error).message.slice(0, 80)}). Reconnect it in Settings → YouTube Accounts (Google ends the login of apps in Testing mode after 7 days), then press Resume. Nothing was paid yet for this step.`); }
    }

    // 1. Director
    step(cur, "running", 10);
    checkStop();
    const hasBp = !!(job.blueprint as { visual_scenes?: unknown[] } | undefined)?.visual_scenes?.length;
    const channelTitles = (await db.jobs(job.workspaceId, 100)).filter((j) => j.channelId === ch.id && j.id !== id).map((j) => (j.blueprint as { youtube_seo_packaging?: { title?: string } } | undefined)?.youtube_seo_packaging?.title).filter((t): t is string => !!t);
    // the sound layers of the channel's last videos: a new video must not sound like them
    const channelSounds = (await db.jobs(job.workspaceId, 30)).filter((j) => j.channelId === ch.id && j.id !== id && j.blueprint).slice(0, 5).flatMap((j) => { const a = (j.blueprint as { audio_architecture?: { continuous_bed?: { layer_name?: string }[]; random_triggers?: { trigger_name?: string }[] } }).audio_architecture; return [...(a?.continuous_bed || []).map((b) => b.layer_name), ...(a?.random_triggers || []).map((t) => t.trigger_name)]; }).filter((t): t is string => !!t);
    const bp = hasBp ? reuse("blueprint", job.blueprint as Awaited<ReturnType<typeof direct>>) : await direct({ niche: job.niche, prompt: job.prompt, scenes: job.options.scenes, duration: job.options.durationMin, language: ch.language, brand: (ch as { brandGuide?: string }).brandGuide, avoidTitles: channelTitles, avoidSounds: Array.from(new Set(channelSounds)), soundLayers: job.options.soundLayers }, s, log, (usd) => { job.cost += usd; });
    if (job.seoOverride) { bp.youtube_seo_packaging = { ...bp.youtube_seo_packaging, ...job.seoOverride }; log("director  ✓ your edited title / description / tags applied"); }
    job.blueprint = bp;
    log(`director  ✓ blueprint: ${bp.visual_scenes.length} scenes · "${bp.youtube_seo_packaging.title}"`);
    step(cur, "done", 100);

    // A valid render from an earlier attempt makes visuals + audio unnecessary (their work files may already be cleaned up).
    const renderKey = `${W}x${H}@${secPerMin}`; // a preview render must not stand in for the full-length one
    const prevRender = ck.render && ck.render.key === renderKey && [ck.render.final, ck.render.thumb, ...ck.render.shorts].every(have) ? ck.render : null;
    const clips: string[] = [];
    const beds: { file: string; db: number }[] = [], triggers: { file: string; db: number; min: number; max: number; pan: boolean }[] = [];
    let whisper: string | null = null;
    const aa = bp.audio_architecture;
    // Manual mode: uploaded assets replace AI generation for the scenes/layers they cover (no API cost for those).
    const man = job.options.manual || {};
    const mine = (id: string) => { const f = uploadPath(job.workspaceId, id); if (!f) throw new Error(`Uploaded file ${id} is missing (data/uploads). Upload it again.`); return f; };
    // Budget visuals: cheapest image model + free local motion; the video model is never called.
    const budget = job.options.visual === "budget";
    // Hybrid: only the first scene (what viewers see first) gets a paid video clip; the rest use free camera motion
    const stillScene = (i: number) => budget || (job.options.visual === "hybrid" && i > 0);
    const [CW, CH] = W > 2000 ? [3840, 2160] : [1920, 1080];
    const kie = s.kieKey ? kieMedia(s.kieKey, budget ? { ...s.kieModels, image: "z-image" } : s.kieModels, s.kiePrices, log, (usd) => { job.cost += usd; }, { metaKey: s.metaKey, workspaceId: job.workspaceId, jobId: job.id, checkpoint: ck, save: () => persist(true) }) : null;
    if (prevRender) { log("resume    ↻ rendered video already exists: skipping visuals and audio"); step(1, "done", 100); step(2, "done", 100); }
    else {
    // 2. Visuals
    cur = 1; step(cur, "running", 0);
    if (job.options.visual === "upload") log("visuals   → AI video OFF: using your uploaded videos only");
    else if (budget) log("visuals   → BUDGET mode: Z-Image keyframes + free local camera motion (no video API)");
    else if (job.options.visual === "hybrid") log("visuals   → HYBRID mode: scene 1 = AI video clip, other scenes = AI image + free camera motion");
    else log(`visuals   → ${kie ? kie.describe() : s.falKey ? s.imageModel + " + " + s.videoModel : "offline stand-in clips (no kie.ai / fal.ai key)"}`);
    // AI video off: scenes without their own upload reuse the uploaded videos in turn (one video can cover the whole length)
    const vids = Object.keys(man.scenes || {}).sort((a, b) => Number(a) - Number(b)).map((k) => man.scenes![k]).filter((id) => kindOf(id) === "video");
    const takesB = new Map<number, string>(); // Klip B per AI scene
    const stills = new Set<number>(); // already seamless (local camera motion)
    for (const [i, sc] of bp.visual_scenes.entries()) {
      checkStop();
      const clipFile = path.join(dir, `clip_${i}.mp4`);
      const up = man.scenes?.[i] ?? (job.options.visual === "upload" && vids.length ? vids[i % vids.length] : undefined);
      // your own image + AI video: the image API is skipped, the image-to-video model animates your picture
      const ownImage = !!(kie && up && kindOf(up) === "image" && !stillScene(i) && job.options.visual !== "upload");
      const motion = ownImage ? ownImageMotion(sc.video_motion_prompt) : sc.video_motion_prompt;
      const keyOf = () => (ownImage ? kie!.ownKeyframe(mine(up!), i, dir) : kie!.keyframe(sc.image_prompt_flux, i, dir));
      if (ownImage) {
        if (have(clipFile)) clips.push(reuse(`clip_${i}.mp4`, clipFile));
        else { log(`manual    ✓ scene ${i + 1}: your image is the keyframe (no image API)`); clips.push(await kie!.clip(motion, (await keyOf()).url, i, dir)); }
      }
      else if (up && kindOf(up) === "video") { clips.push(mine(up)); log(`manual    ✓ scene ${i + 1}: your video${man.scenes?.[i] ? "" : " (reused)"}`); }
      else if (up) {
        // still image → seamless slow camera-motion loop; the renderer loops it to scene length
        if (!have(clipFile)) await stillToLoop(mine(up), clipFile, CW, CH, job.options.encoder);
        clips.push(clipFile); stills.add(i); log(`manual    ✓ scene ${i + 1}: your image + free camera motion`);
      }
      else if (have(clipFile)) { clips.push(reuse(`clip_${i}.mp4`, clipFile)); if (stillScene(i)) stills.add(i); } // camera-motion clips are already seamless
      else if (job.options.visual === "upload") throw new Error("AI video is off but no video was uploaded. Upload at least one video and launch again.");
      else if (stillScene(i)) {
        const key = kie ? await kie.keyframe(sc.image_prompt_flux, i, dir) : await makeKeyframe(sc.image_prompt_flux, i, dir, s.falKey, s.imageModel, log);
        clips.push(await stillToLoop(key.file, clipFile, CW, CH, job.options.encoder)); stills.add(i);
        if (!kie && s.falKey) job.cost += 0.06;
        log(`budget    ✓ scene ${i + 1}: image + free camera motion (no video API)`);
      }
      else if (kie) {
        const key = await kie.keyframe(sc.image_prompt_flux, i, dir);
        clips.push(await kie.clip(sc.video_motion_prompt, key.url, i, dir));
      } else {
        const key = await makeKeyframe(sc.image_prompt_flux, i, dir, s.falKey, s.imageModel, log);
        clips.push(await makeClip(sc.video_motion_prompt, key, i, dir, s.falKey, s.videoModel, log));
        job.cost += s.falKey ? 0.06 + 0.45 : 0;
      }
      // Klip B: a second take from the same keyframe, alternated with Klip A so the loop is harder to notice
      if (kie && (!up || ownImage) && !stillScene(i) && job.options.visual !== "upload" && !have(path.join(dir, `block_${i}.mp4`))) {
        checkStop();
        try {
          const bFile = path.join(dir, `clip_${i}b.mp4`);
          const key = have(bFile) ? null : await keyOf();
          takesB.set(i, key ? await kie.clip(`${motion} Alternate take: the same scene and natural motions with different timing and rhythm, a slight gentle swell halfway, then calm again.`, key.url, i, dir, "b") : reuse(`clip_${i}b.mp4`, bFile));
        } catch (e) {
          if ((e as { kind?: string }).kind !== "failed") throw e; // no credits, network, stop: Resume continues here
          log(`visuals   ⚠ scene ${i + 1}: Klip B failed on kie.ai (not charged), using Klip A only`);
        }
      }
      prog(cur)(((i + 1) / bp.visual_scenes.length) * 100);
      log(`visuals   ✓ scene ${i + 1} clip ready`);
    }
    // Seamless loops: crossfade each short clip's end into its start so hours of repetition show no jump
    for (const [i, c] of clips.entries()) {
      if (stills.has(i)) continue;
      const block = path.join(dir, `block_${i}.mp4`), b = takesB.get(i);
      if (b && !have(block)) {
        const m = await masterBlock([c, b], block, Math.min(60, (bp.visual_scenes[i].duration_minutes * secPerMin) / 4));
        log(`loop      ✓ scene ${i + 1}: master block ${m.seconds.toFixed(1)}s from Klip A + B${"order" in m ? ` (${m.order})` : ""}, repeated by stream copy`);
      }
      if (have(block)) { clips[i] = block; continue; }
      const loopFile = path.join(dir, `loop_${i}.mp4`);
      if (!have(loopFile)) {
        const r = await seamlessLoop(c, loopFile);
        const sceneSec = Math.round(bp.visual_scenes[i].duration_minutes * secPerMin);
        log(`loop      ✓ scene ${i + 1}: ${r.seconds.toFixed(1)}s seamless loop → repeated ~${Math.max(1, Math.round(sceneSec / Math.max(r.seconds, 0.5)))}× to fill ${Math.round(sceneSec / 60)} min`);
      }
      clips[i] = loopFile;
    }
    step(cur, "done", 100);

    // 3. Audio
    cur = 2; step(cur, "running", 0);
    for (const b of man.beds || []) { beds.push({ file: mine(b.id), db: b.db }); log(`manual    ✓ bed: your audio (${b.db} dB)`); }
    for (const t of man.triggers || []) {
      triggers.push({ file: mine(t.id), db: t.db, min: preview ? 3 : 45, max: preview ? 8 : 180, pan: true });
      log(`manual    ✓ trigger: your audio (${t.db} dB, every 45-180s)`);
    }
    const aiBeds = man.aiBeds ?? !man.beds?.length, aiTriggers = man.aiTriggers ?? !man.triggers?.length;
    if (!aiBeds) aa.continuous_bed = [];
    if (!aiTriggers) aa.random_triggers = [];
    const layers = soundLayerCount(job.options.soundLayers);
    const capped = capSoundLayers(aa, layers); // older blueprints asked for up to 10 paid layers; your own uploads are free and not counted
    if (capped) log(`sound     ${capped} extra layer(s) skipped: ${layers} sound generation(s) chosen for this video`);
    const total = Math.max(1, aa.continuous_bed.length + aa.random_triggers.length);
    // Sound design: every AI sound prompt gets the niche's mic/space/stereo/noise-floor descriptors (see lib/sound-design.ts)
    for (const b of aa.continuous_bed) b.elevenlabs_sfx_prompt = enhanceSoundPrompt(b.elevenlabs_sfx_prompt, job.niche, "bed");
    for (const t of aa.random_triggers) t.elevenlabs_sfx_prompt = enhanceSoundPrompt(t.elevenlabs_sfx_prompt, job.niche, "trigger");
    if (total) log(`sound     ✓ profile "${profileFor(job.niche).label}": ${aa.continuous_bed.length} bed(s), ${aa.random_triggers.length} trigger(s) engineered for realism`);
    for (const [i, b] of aa.continuous_bed.entries()) {
      checkStop();
      // music niches (lullaby, piano, singing bowls…) get a real instrumental track as the first bed on kie.ai
      const music = kie && i === 0 && findNiche(job.niche)?.category === "Sound Healing & Music";
      const musicPrompt = b.elevenlabs_sfx_prompt.replace(/,?\s*(no music|ambience|stereo|high fidelity)\b/gi, "").replace(/\s*,\s*,/g, ",").trim();
      const file = music ? await kie!.music(`${musicPrompt}. Slow, calm instrumental for sleep and meditation, no vocals.`, dir)
        : kie ? await kie.sound(b.elevenlabs_sfx_prompt, 22, `bed_${i}`, dir) : have(path.join(dir, `bed_${i}.mp3`)) ? reuse(`bed_${i}.mp3`, path.join(dir, `bed_${i}.mp3`)) : await makeSfx(b.elevenlabs_sfx_prompt, 22, `bed_${i}`, dir, s.elevenKey, "bed");
      beds.push({ file, db: b.volume_db });
      prog(cur)(((i + 1) / total) * 90); log(`sound     ✓ bed "${b.layer_name}"`);
    }
    for (const [i, t] of aa.random_triggers.entries()) {
      checkStop();
      triggers.push({ file: kie ? await kie.sound(t.elevenlabs_sfx_prompt, 5, `trig_${i}`, dir) : have(path.join(dir, `trig_${i}.mp3`)) ? reuse(`trig_${i}.mp3`, path.join(dir, `trig_${i}.mp3`)) : await makeSfx(t.elevenlabs_sfx_prompt, 5, `trig_${i}`, dir, s.elevenKey, "trigger"), db: t.volume_db,
        min: preview ? 3 : t.min_interval_seconds, max: preview ? 8 : t.max_interval_seconds, pan: t.stereo_pan_random });
      prog(cur)(((aa.continuous_bed.length + i + 1) / total) * 90); log(`sound     ✓ trigger "${t.trigger_name}"`);
    }
    whisper = aa.whisper_script.enabled ? (have(path.join(dir, "whisper.mp3")) ? reuse("whisper.mp3", path.join(dir, "whisper.mp3")) : await makeWhisper(aa.whisper_script.text, dir, s.elevenKey)) : null;
    if (aa.whisper_script.enabled) log(whisper ? "11labs    ✓ whisper voice-over" : "11labs    ⚠ whisper skipped (no key)");
    if (!kie) job.cost += s.elevenKey ? 0.02 * total : 0;
    step(cur, "done", 100);
    }

    // 4. Render
    checkStop();
    cur = 3; step(cur, "running", 0);
    if (!prevRender) {
      // enough free disk for this render? (better to stop now than fail after an hour of work)
      const need = renderNeedBytes(bp.visual_scenes.reduce((a, sc) => a + Math.round(sc.duration_minutes * secPerMin), 0), W);
      const { free } = diskSpace(OUT);
      if (free < need) throw new Error(`Not enough free disk space: this render needs about ${gb(need)}, the disk has ${gb(free)} free. Free space (Settings → API Keys → Disk space, or delete old videos) and press Resume.`);
    }
    // channel watermark: the name/logo set in Channel Treatment, else the YouTube channel name + avatar
    // (else the AuraFlow channel name and a letter badge)
    const yt = s.youtube[ch.id];
    const ownLogo = ch.brandLogo ? uploadPath(job.workspaceId, ch.brandLogo) : null;
    const brand = prevRender ? undefined : { name: ch.brandName || yt?.title || ch.name, typed: !!ch.brandName, logo: ownLogo || (await fetchLogo(yt?.avatar, dir)) };
    const r = prevRender ? reuse("rendered video", prevRender) : await render({
      dir, outDir: OUT, jobId: id, width: W, height: H, fps: 24, shorts: job.options.shorts, shortsSeconds: preview ? 8 : 45, whisper,
      scenes: bp.visual_scenes.map((sc, i) => ({ clip: clips[i], seconds: Math.round(sc.duration_minutes * secPerMin) })),
      beds, triggers, master: masterFor(job.niche), encoder: job.options.encoder, brand,
    }, log, (p) => prog(cur)(storageKind() === "s3" ? p * 0.85 : p));
    if (!prevRender) {
      // a fresh render wrote a plain frame as <id>.jpg: the designed thumbnail is made again from the NEW video's best frame
      ck.thumbDone = false;
      fs.rmSync(path.join(OUT, `${id}_base.jpg`), { force: true });
    }
    ck.render = { ...r, key: renderKey }; persist(true);
    // keep what earlier runs recorded (YouTube id, schedule, privacy, Shorts ids, risk): only the file links are refreshed
    job.output = { ...job.output, video: `/api/renders/${id}.mp4`, thumbnail: `/api/renders/${id}.jpg`, shorts: r.shorts.map((f) => `/api/renders/${path.basename(f)}`), storage: job.output?.storage === "s3" ? "s3" : "local" };
    const files = [r.final, r.thumb, ...r.shorts];
    if (storageKind() === "s3") {
      // push outputs to the shared bucket so any web server can serve them
      const keys: Record<string, string> = {}; let bytes = 0;
      for (const [k, f] of files.entries()) {
        const key = keyFor(job.workspaceId, id, f);
        const t0 = Date.now();
        const res = await putFile(f, key, (pct) => { try { prog(cur)(85 + ((k + pct / 100) / files.length) * 15); } catch { /* progress only */ } });
        keys[path.basename(f)] = key; bytes += res.size;
        log(`storage   ✓ ${path.basename(f)} → s3://${process.env.S3_BUCKET}/${key} (${(res.size / 1048576).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
      }
      job.output = { ...job.output, storage: "s3", keys, bytes };
    }
    log(`ffmpeg    ✓ final ${r.total}s ${W}x${H} → ${job.output.video}`);
    step(cur, "done", 100);

    // 5. Originality + upload
    checkStop();
    cur = 4; step(cur, "running", 10);
    const recent = (await db.jobs(job.workspaceId, 50)).filter((j) => j.channelId === job.channelId && j.id !== id && j.blueprint).slice(0, 10);
    const look = mostSimilar(bp.youtube_seo_packaging.title, recent.map((j) => (j.blueprint as typeof bp).youtube_seo_packaging.title));
    const sameTitle = look.score >= 0.5; // e.g. "Heavy Rain on Cabin Porch | …" twice
    if (sameTitle) log(`originality ⚠ title looks like an earlier video ("${look.text}", ${Math.round(look.score * 100)}% same words): uploaded as a private draft for review`);
    const risk = Math.min(100, (bp.visual_scenes.length < 4 ? 30 : 5) + (sameTitle ? 40 : 0) + (aa.random_triggers.length + (man.triggers?.length || 0) === 0 ? 20 : 0));
    log(`originality ${risk < 30 ? "✓" : "⚠"} reused-content risk ${risk}% (${risk < 30 ? "LOW" : "REVIEW"})`);
    const seo = bp.youtube_seo_packaging;
    // Designed thumbnail: the best frame of the video + color grade + big hook text. Replaces the plain frame.
    // A clean copy of the picture is kept (<job>_base.jpg) so the text can be changed later without paying again.
    if (!ck.thumbDone) {
      try {
        checkStop();
        const base = path.join(OUT, `${id}_base.jpg`);
        const source = ck.thumbBase === "ai" ? "AI picture" : "video frame";
        if (!have(base)) {
          ck.thumbBase = undefined;
          // the picture always comes from this video itself (no outside or AI image): the best-looking of 12 moments
          ck.thumbBase = "frame";
          const f = await bestFrame(r.final, r.total, base);
          ck.thumbAt = f.at;
          log(`thumb     ✓ best frame of the video at ${Math.floor(f.at / 60)}:${String(Math.floor(f.at % 60)).padStart(2, "0")} (exposure, contrast, color, sharpness)`);
        }
        const hook = hookLines(seo.shorts_hook_caption || seo.title), sub = subLine(job.options.durationMin, findNiche(job.niche)?.category);
        await composeThumbnail(base, r.thumb, hook, sub);
        if (job.output?.storage === "s3" && job.output.keys?.[path.basename(r.thumb)]) await putFile(r.thumb, job.output.keys[path.basename(r.thumb)]);
        ck.thumbDone = true; ck.thumbBase = ck.thumbBase ?? "frame"; await persist(true);
        log(`thumb     ✓ designed thumbnail (${source}): "${hook.join(" ")}" · ${sub}`);
      } catch (e) {
        if (e instanceof StopError) throw e;
        log(`thumb     ⚠ designed thumbnail failed (${(e as Error).message.slice(0, 140)}): the plain video frame is used`);
      }
    }
    const requireReview = (ch as { requireReview?: boolean }).requireReview === true;
    const needsReview = risk >= 30 || job.options.publish === "draft" || requireReview;
    if (requireReview && job.options.publish !== "draft") log("youtube   → channel setting \"Require human review\": uploading as a private draft");
    job.output = { ...job.output, risk };
    // one prime-time slot per channel per day: skip days already taken by this channel's other scheduled videos
    const taken = (await db.jobs(job.workspaceId, 200)).filter((j) => j.channelId === ch.id && j.id !== id && j.output?.publishAt && new Date(j.output.publishAt).getTime() > Date.now()).map((j) => new Date(j.output!.publishAt!).getTime());
    let slot = nextPrimeTime();
    for (let k = 0; k < 60 && taken.some((t) => Math.abs(t - slot.getTime()) < 12 * 36e5); k++) slot = nextPrimeTime(21, "America/New_York", new Date(slot.getTime() + 2 * 36e5));
    const publishAt = needsReview ? undefined : job.output.publishAt ? new Date(job.output.publishAt) : slot;
    // chapters (one per scene) at the end of the description: YouTube turns them into a seekable chapter bar
    const chapters = bp.visual_scenes.map((sc) => ({ title: sc.chapter_title.replace(/^[\d:]+\s*-\s*/, ""), seconds: Math.round(sc.duration_minutes * secPerMin) }));
    const videoId = job.output.youtubeId ? reuse(`YouTube upload ${job.output.youtubeId}`, job.output.youtubeId) : preview ? (log("youtube   ⚠ preview mode → upload skipped"), null) : await upload({
      creds: s.youtube[ch.id] ?? {}, file: r.final, thumb: r.thumb, title: seo.title, description: withChapters(seo.description, chapters), tags: seo.tags,
      session: { get: () => ck.upload, set: (v) => { ck.upload = v; persist(true); } },
      publishAt, synthetic: true, categoryId: "24", language: ch.language.startsWith("English") ? "en" : undefined,
    }, log, prog(cur));
    if (videoId && !job.output.youtubeId) { job.output = { ...job.output, youtubeId: videoId, privacy: "private", publishAt: publishAt?.toISOString() }; }
    if (videoId) { await persist(true); ck.upload = undefined; await persist(true); } // id saved first, then the session: never uploaded twice
    // Shorts funnel: each vertical Short goes up as its own video (same privacy/schedule) with a link to the full video.
    // A failed Short never fails the job: the long video is what matters.
    if (videoId && job.options.shorts && !preview) {
      for (const [k, f] of r.shorts.entries()) {
        const name = path.basename(f);
        if (job.output.shortIds?.[name] || !have(f)) continue;
        try {
          checkStop();
          const hook = (seo.shorts_hook_caption || seo.title).replace(/#\S+/g, "").trim();
          const sid = await upload({
            creds: s.youtube[ch.id] ?? {}, file: f, title: `${hook} #Shorts`, synthetic: true, categoryId: "24", publishAt,
            description: `Full ${Math.round(r.total / 60)}-minute version: https://youtu.be/${videoId}\n\n${seo.title}\n\n#shorts #asmr`, tags: seo.tags.slice(0, 10),
            language: ch.language.startsWith("English") ? "en" : undefined,
            session: { get: () => ck.shortUploads?.[name], set: (v) => { ck.shortUploads ||= {}; if (v) ck.shortUploads[name] = v; else delete ck.shortUploads[name]; persist(true); } },
          }, (m) => log(m.replace("youtube   ", "short     ")), () => {});
          if (sid) { job.output.shortIds = { ...job.output.shortIds, [name]: sid }; await persist(true); if (ck.shortUploads) delete ck.shortUploads[name]; await persist(true); log(`short     ✓ Short ${k + 1} uploaded (youtu.be/${sid}); set "Related video" to the full video in YouTube Studio`); }
        } catch (e) { if (e instanceof StopError) throw e; log(`short     ⚠ Short ${k + 1} not uploaded: ${(e as Error).message.slice(0, 160)}`); }
      }
    }
    step(cur, "done", 100);

    job.status = "done";
    await db.updateChannel(ch.id, { uploads: ch.uploads + 1, risk });
    log(`done      ✓ total est. cost $${job.cost.toFixed(2)}`);
    const title = (job.blueprint as { youtube_seo_packaging?: { title: string } })?.youtube_seo_packaging?.title || job.niche;
    notify(job.workspaceId, { kind: "job.done", key: `job:${id}`, severity: "success", link: "/?view=queue",
      title: `${ch.name}: video ready`,
      body: `"${title}"\n${job.output?.youtubeId ? `Uploaded to YouTube (${job.output.youtubeId})${risk >= 30 || job.options.publish === "draft" ? " as a private draft, needs review" : ", scheduled for prime time"}.` : "Rendered and saved. Not uploaded (preview mode or channel not connected)."}` });
    // preview jobs keep their keyframes/clips/audio so they can be re-rendered full length without paying again
    // Windows can briefly lock a file (antivirus, thumbnail cache): retry, and never let cleanup turn a finished job into an error
    if (!process.env.KEEP_WORK_FILES && !preview) { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (e) { log(`cleanup   ⚠ work files not removed (${(e as Error).message.slice(0, 80)}); delete data/work/${id} later`); } }
    else if (preview) log("resume    ✓ work files kept: turn Preview mode off and Resume to render full length from them");
    // the bucket now holds the outputs; free this machine's disk (YouTube upload already used the local file)
    if (job.output?.storage === "s3" && !process.env.KEEP_LOCAL_RENDERS) {
      for (const f of files) { try { fs.rmSync(f, { force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* removed later by the disk cleanup */ } }
      log("storage   ✓ local copies removed (bucket is the source of truth)");
    }
  } catch (e) {
    // a killed ffmpeg reports a plain exit error: the Stop flag tells it apart from a real failure
    const stopped = e instanceof StopError || !!job.stopRequested || stopRequestedHere();
    job.status = "error"; job.error = stopped ? new StopError().message : (e as Error).message; job.stopRequested = false;
    if (stopped) { log(`stopped   ⏹ ${job.error}`); job.steps[cur].state = "pending"; clearInterval(heartbeat); await recordCredits(); await persist(true); return; }
    notify(job.workspaceId, { kind: "job.error", key: `job:${id}:error`, severity: "critical", link: "/?view=queue",
      title: `${ch.name}: render failed at "${job.steps[cur]?.name}"`, body: job.error.slice(0, 400) });
    step(cur, "error");
    log(`error     ✗ ${job.error}`);
  }
  clearInterval(heartbeat);
  await recordCredits();
  await persist(true);
}
