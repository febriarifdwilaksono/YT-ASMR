import path from "path";
import { modelByKey, unitCostUsd, DEFAULT_SELECTION, type KieSelection, type Modality } from "@/lib/kie-catalog";
import { runTask, runSuno, download } from "./kie";

/** kie.ai-backed media steps (same outputs as media.ts). `cost` collects USD per call from catalog prices. */
export function kieMedia(key: string, sel: KieSelection = {}, prices: Record<string, number> = {}, log: (m: string) => void, cost: (usd: number) => void) {
  const pick = (m: Modality) => { const x = modelByKey(sel[m] ?? DEFAULT_SELECTION[m]); if (!x) throw new Error(`Unknown kie model for ${m}`); return x; };
  const charge = (m: ReturnType<typeof pick>, seconds?: number) => { const c = unitCostUsd(m, prices[m.key], seconds); if (c != null) cost(c); };
  return {
    describe: () => `${pick("image").name} + ${pick("video").name} + ${pick("sound").name} (kie.ai)`,
    async keyframe(prompt: string, i: number, dir: string) {
      const m = pick("image");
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
