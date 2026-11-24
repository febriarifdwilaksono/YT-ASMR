import path from "path";
import { modelByKey, RETIRED_MODELS, unitCostUsd, DEFAULT_SELECTION, type KieSelection, type Modality } from "@/lib/kie-catalog";
import fs from "fs";
import { runTask, runSuno, download, uploadToKie, type TaskSlot } from "./kie";
import { ffmpeg } from "./media";
import type { JobCheckpoint } from "./db-types";
import { metaImage } from "./meta";
import { storageKind, keyFor, putFile, signedUrl } from "./storage";

/** kie.ai-backed media steps (same outputs as media.ts). `cost` collects USD per call from catalog prices. */
export function kieMedia(key: string, sel: KieSelection = {}, prices: Record<string, number> = {}, log: (m: string) => void, cost: (usd: number) => void, extra: { metaKey?: string; workspaceId?: string; jobId?: string; checkpoint?: JobCheckpoint; save?: () => void } = {}) {
  // Resume support: a finished asset on disk is reused as-is; a submitted-but-not-downloaded task is polled again, not re-bought.
  const ck = extra.checkpoint;
  const slot = (name: string): TaskSlot | undefined => ck && {
    get: () => ck.tasks?.[name],
    set: (id) => { ck.tasks ||= {}; if (id) ck.tasks[name] = id; else delete ck.tasks[name]; extra.save?.(); },
  };
  const have = (file: string) => fs.existsSync(file) && fs.statSync(file).size > 0;
  const reuse = (file: string) => { log(`resume    ↻ reusing ${path.basename(file)} (no new API call)`); return file; };
  const pick = (m: Modality) => { const k = sel[m] ?? DEFAULT_SELECTION[m]; const x = modelByKey(RETIRED_MODELS[k] ?? k); if (!x) throw new Error(`Unknown kie model for ${m}`); return x; };
  const charge = (m: ReturnType<typeof pick>, seconds?: number) => { const c = unitCostUsd(m, prices[m.key], seconds); if (c != null) cost(c); };
  const ownKeys = new Map<number, { file: string; url: string }>(); // uploaded again on every run: kie keeps files only 24 h
  return {
    describe: () => `${pick("image").name} + ${pick("video").name} + ${pick("sound").name} (kie.ai)`,
    async keyframe(prompt: string, i: number, dir: string) {
      const m = pick("image");
      const cached = path.join(dir, `key_${i}.png`), cachedUrl = ck?.keyUrls?.[i];
      if (cachedUrl && have(cached)) return { file: reuse(cached), url: cachedUrl };
      const remember = (r: { file: string; url: string }) => { if (ck) { ck.keyUrls ||= {}; ck.keyUrls[i] = r.url; extra.save?.(); } return r; };
      if (m.provider === "meta") {
        if (!extra.metaKey) throw new Error("Meta Muse Image is selected but no Meta API key is saved (Settings → API Keys).");
        log(`meta      → ${m.name}`);
        const r = await metaImage(extra.metaKey, prompt, "16:9");
        charge(m);
        const file = path.join(dir, `key_${i}.png`);
        if (r.bytes) fs.writeFileSync(file, r.bytes); else await download(r.url!, file);
        if (r.url) return remember({ file, url: r.url });
        // image-to-video on kie.ai needs a URL: publish the keyframe to the bucket and hand over a short-lived signed link
        if (storageKind() !== "s3") throw new Error("Muse Image returned the image as data, and image-to-video needs a public URL. Configure S3/R2 storage (S3_BUCKET) or pick another image model.");
        const key = keyFor(extra.workspaceId || "ws", extra.jobId || "job", `key_${i}.png`);
        await putFile(file, key);
        return remember({ file, url: await signedUrl(key, { ttlSec: 24 * 3600 }) });
      }
      const sl = slot(`key_${i}`);
      const [url] = await runTask(key, m, m.input({ prompt, aspect: "16:9" }), log, 20, sl, () => charge(m));
      const r = remember({ file: await download(url, cached), url });
      sl?.set(undefined);
      return r;
    },
    /** The user's own picture as keyframe: no image model is called. Cropped to 16:9, at most 1920x1080 (kie allows 10 MB). */
    async ownKeyframe(image: string, i: number, dir: string) {
      const known = ownKeys.get(i);
      if (known) return known;
      const file = path.join(dir, `ownkey_${i}.jpg`);
      await ffmpeg(["-i", image, "-frames:v", "1", "-vf", "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,format=yuvj420p", "-q:v", "2", file]);
      const r = { file, url: await uploadToKie(key, file) };
      ownKeys.set(i, r);
      return r;
    },
    /** Thumbnail base picture with the dedicated thumbnail model (Settings → AI Models). */
    async thumbnail(prompt: string, out: string) {
      const k = sel.thumb ?? DEFAULT_SELECTION.thumb; const m = modelByKey(k)?.modality === "image" ? modelByKey(k)! : pick("image");
      if (have(out)) return reuse(out);
      if (m.provider === "meta") throw new Error("Pick a kie.ai image model for thumbnails (Settings → AI Models).");
      const sl = slot("thumb");
      log(`thumb     → ${m.name}`);
      const [url] = await runTask(key, m, m.input({ prompt, aspect: "16:9" }), log, 20, sl, () => charge(m));
      await download(url, out); sl?.set(undefined);
      return out;
    },
    /** `variant` "b" = Klip B: a second take of the same scene from the same keyframe. */
    async clip(motion: string, keyUrl: string, i: number, dir: string, variant: "" | "b" = "") {
      const out = path.join(dir, `clip_${i}${variant}.mp4`);
      if (have(out)) return reuse(out);
      const run = async (m: ReturnType<typeof pick>) => {
        // the slot carries the model key: a task of another model is never polled as if it were this one
        const sl = slot(`clip_${i}${variant}_${m.key}`);
        const [url] = await runTask(key, m, m.input({ prompt: motion, imageUrl: keyUrl, seconds: m.clipSeconds ?? 5 }), log, 30, sl, () => charge(m, m.clipSeconds ?? 5));
        await download(url, out); sl?.set(undefined);
        return out;
      };
      const m = pick("video");
      try { return await run(m); }
      catch (e) {
        // kie failed the task itself (not charged): try the other cheap first-last-frame model once instead of failing the video
        const alt = modelByKey(m.key === "hailuo-02-768" ? "seedance-2-mini" : "hailuo-02-768")!;
        if ((e as { kind?: string }).kind !== "failed") throw e;
        log(`kie       ⚠ ${m.name} failed on kie.ai, trying ${alt.name} for this scene`);
        return run(alt);
      }
    },
    async sound(prompt: string, seconds: number, name: string, dir: string) {
      const m = pick("sound");
      const out = path.join(dir, `${name}.mp3`);
      if (have(out)) return reuse(out);
      const sl = slot(name);
      const [url] = await runTask(key, m, m.input({ prompt, seconds }), log, 20, sl, () => charge(m));
      await download(url, out); sl?.set(undefined);
      return out;
    },
    async music(prompt: string, dir: string) {
      const m = pick("music");
      if (have(path.join(dir, "music.mp3"))) return reuse(path.join(dir, "music.mp3"));
      const sl = slot("music");
      const url = await runSuno(key, prompt, log, 10, sl, () => charge(m));
      await download(url, path.join(dir, "music.mp3")); sl?.set(undefined);
      return path.join(dir, "music.mp3");
    },
  };
}
