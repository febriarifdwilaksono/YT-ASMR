import path from "path";
import { modelByKey, unitCostUsd, DEFAULT_SELECTION, type KieSelection, type Modality } from "@/lib/kie-catalog";
import fs from "fs";
import { runTask, runSuno, download } from "./kie";
import { metaImage } from "./meta";
import { storageKind, keyFor, putFile, signedUrl } from "./storage";

/** kie.ai-backed media steps (same outputs as media.ts). `cost` collects USD per call from catalog prices. */
export function kieMedia(key: string, sel: KieSelection = {}, prices: Record<string, number> = {}, log: (m: string) => void, cost: (usd: number) => void, extra: { metaKey?: string; workspaceId?: string; jobId?: string } = {}) {
  const pick = (m: Modality) => { const x = modelByKey(sel[m] ?? DEFAULT_SELECTION[m]); if (!x) throw new Error(`Unknown kie model for ${m}`); return x; };
  const charge = (m: ReturnType<typeof pick>, seconds?: number) => { const c = unitCostUsd(m, prices[m.key], seconds); if (c != null) cost(c); };
  return {
    describe: () => `${pick("image").name} + ${pick("video").name} + ${pick("sound").name} (kie.ai)`,
    async keyframe(prompt: string, i: number, dir: string) {
      const m = pick("image");
      if (m.provider === "meta") {
        if (!extra.metaKey) throw new Error("Meta Muse Image is selected but no Meta API key is saved (Settings → API Keys).");
        log(`meta      → ${m.name}`);
        const r = await metaImage(extra.metaKey, prompt, "16:9");
        charge(m);
        const file = path.join(dir, `key_${i}.png`);
        if (r.bytes) fs.writeFileSync(file, r.bytes); else await download(r.url!, file);
        if (r.url) return { file, url: r.url };
        // image-to-video on kie.ai needs a URL: publish the keyframe to the bucket and hand over a short-lived signed link
        if (storageKind() !== "s3") throw new Error("Muse Image returned the image as data, and image-to-video needs a public URL. Configure S3/R2 storage (S3_BUCKET) or pick another image model.");
        const key = keyFor(extra.workspaceId || "ws", extra.jobId || "job", `key_${i}.png`);
        await putFile(file, key);
        return { file, url: await signedUrl(key, { ttlSec: 3600 }) };
      }
      const [url] = await runTask(key, m, m.input({ prompt, aspect: "16:9" }), log);
      charge(m);
      return { file: await download(url, path.join(dir, `key_${i}.png`)), url };
    },
    async clip(motion: string, keyUrl: string, i: number, dir: string) {
      const m = pick("video");
      const [url] = await runTask(key, m, m.input({ prompt: motion, imageUrl: keyUrl, seconds: m.clipSeconds ?? 5 }), log, 30);
      charge(m, m.clipSeconds ?? 5);
      return download(url, path.join(dir, `clip_${i}.mp4`));
    },
    async sound(prompt: string, seconds: number, name: string, dir: string) {
      const m = pick("sound");
      const [url] = await runTask(key, m, m.input({ prompt, seconds }), log);
      charge(m);
      return download(url, path.join(dir, `${name}.mp3`));
    },
    async music(prompt: string, dir: string) {
      const m = pick("music");
      const url = await runSuno(key, prompt, log);
      charge(m);
      return download(url, path.join(dir, "music.mp3"));
    },
  };
}
