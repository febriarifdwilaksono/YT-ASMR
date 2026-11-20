import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { ffmpeg, run } from "./media";

/** ffmpeg 7+ reads a filter graph from a file with "-/filter_complex FILE"; older versions use "-filter_complex_script FILE"
 *  (deprecated in 7, removed later). Detected once from `ffmpeg -version`. */
let ffmpegMajor: number | null = null;
async function filterScriptArgs(file: string) {
  if (ffmpegMajor === null) {
    try { const { stdout } = await promisify(execFile)("ffmpeg", ["-version"]); ffmpegMajor = Number(stdout.match(/ffmpeg version n?(\d+)/)?.[1] ?? 6); }
    catch { ffmpegMajor = 6; }
  }
  return ffmpegMajor >= 7 ? ["-/filter_complex", file] : ["-filter_complex_script", file];
}

export interface RenderInput {
  dir: string; outDir: string; jobId: string;
  scenes: { clip: string; seconds: number }[];
  beds: { file: string; db: number }[];
  triggers: { file: string; db: number; min: number; max: number; pan: boolean }[];
  whisper?: string | null;
  width: number; height: number; fps: number;
  shorts: boolean; shortsSeconds: number;
}

/** Seeded RNG so a re-render of the same job gives identical trigger placement. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export async function render(r: RenderInput, log: (m: string) => void, progress: (p: number) => void) {
  const total = r.scenes.reduce((a, s) => a + s.seconds, 0);
  const vf = `scale=${r.width}:${r.height}:force_original_aspect_ratio=increase,crop=${r.width}:${r.height},fps=${r.fps},format=yuv420p`;

  // 1) each scene: loop the short clip to scene length, fade in/out for smooth chapter transitions
  const segs: string[] = [];
  for (const [i, s] of r.scenes.entries()) {
    const out = path.join(r.dir, `seg_${i}.mp4`);
    const fade = Math.min(2, s.seconds / 4);
    log(`ffmpeg    → scene ${i + 1}: loop ${s.seconds}s @ ${r.width}x${r.height}`);
    await ffmpeg(["-stream_loop", "-1", "-i", s.clip, "-t", String(s.seconds), "-an",
      "-vf", `${vf},fade=t=in:d=${fade},fade=t=out:st=${s.seconds - fade}:d=${fade}`,
      "-c:v", "libx264", "-preset", r.width > 2000 ? "medium" : "veryfast", "-crf", "20", out]);
    segs.push(out);
    progress(((i + 1) / r.scenes.length) * 45);
  }
  const list = path.join(r.dir, "segs.txt");
  fs.writeFileSync(list, segs.map((s) => `file '${s}'`).join("\n"));
  const video = path.join(r.dir, "video.mp4");
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", video]);

  // 2) audio: looped beds + randomly timed / panned triggers (+ optional whisper) → loudnorm -14 LUFS
  const inputs: string[] = [];
  const graph: string[] = [];
  const mix: string[] = [];
  let idx = 0;
  for (const b of r.beds) {
    inputs.push("-stream_loop", "-1", "-i", b.file);
    graph.push(`[${idx}:a]atrim=0:${total},aformat=channel_layouts=stereo,volume=${b.db}dB[b${idx}]`); mix.push(`[b${idx}]`); idx++;
  }
  const rand = rng(r.jobId.split("").reduce((a, c) => a + c.charCodeAt(0), 7));
  for (const t of r.triggers) {
    const times: number[] = [];
    for (let at = t.min * rand(); at < total - 10; at += t.min + rand() * (t.max - t.min)) times.push(at);
    if (!times.length) continue;
    inputs.push("-i", t.file);
    const src = idx++;
    graph.push(`[${src}:a]aformat=channel_layouts=stereo,volume=${t.db}dB,asplit=${times.length}${times.map((_, k) => `[t${src}_${k}]`).join("")}`);
    times.forEach((at, k) => {
      const p = t.pan ? rand() : 0.5;
      const ms = Math.round(at * 1000);
      graph.push(`[t${src}_${k}]pan=stereo|c0=${(1.6 * (1 - p)).toFixed(2)}*c0|c1=${(1.6 * p).toFixed(2)}*c1,adelay=${ms}|${ms}[o${src}_${k}]`);
      mix.push(`[o${src}_${k}]`);
    });
    log(`ffmpeg    → trigger placed ×${times.length} (random interval ${t.min}-${t.max}s${t.pan ? ", random pan" : ""})`);
  }
  if (r.whisper) {
    inputs.push("-i", r.whisper);
    graph.push(`[${idx}:a]aformat=channel_layouts=stereo,adelay=4000|4000[w]`); mix.push("[w]"); idx++;
  }
  graph.push(`${mix.join("")}amix=inputs=${mix.length}:duration=longest:normalize=0,atrim=0:${total}[aout]`);
  const fc = path.join(r.dir, "audio_graph.txt");
  fs.writeFileSync(fc, graph.join(";\n"));
  const mixed = path.join(r.dir, "mix.flac");
  log(`ffmpeg    → mixing ${mix.length} audio streams`);
  await ffmpeg([...inputs, ...(await filterScriptArgs(fc)), "-map", "[aout]", "-ar", "48000", mixed]);
  // two-pass EBU R128: measure, then apply linear normalization to hit -14 LUFS precisely
  const target = "I=-14:TP=-1.5:LRA=11";
  let stats = "";
  await run("ffmpeg", ["-hide_banner", "-i", mixed, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], (l) => { stats += l; });
  const m = JSON.parse(stats.slice(stats.lastIndexOf("{"), stats.lastIndexOf("}") + 1));
  log(`ffmpeg    → measured ${m.input_i} LUFS → normalizing to -14 LUFS (2-pass)`);
  const audio = path.join(r.dir, "audio.m4a");
  await ffmpeg(["-i", mixed, "-af", `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`, "-c:a", "aac", "-b:a", "256k", audio]);
  progress(80);

  // 3) mux
  fs.mkdirSync(r.outDir, { recursive: true });
  const final = path.join(r.outDir, `${r.jobId}.mp4`);
  await ffmpeg(["-i", video, "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-movflags", "+faststart", final]);
  progress(90);

  // 4) thumbnail frame + vertical Shorts cut from the first scene
  const thumb = path.join(r.outDir, `${r.jobId}.jpg`);
  await ffmpeg(["-ss", String(Math.min(3, total / 2)), "-i", final, "-frames:v", "1", "-q:v", "2", thumb]);
  const shorts: string[] = [];
  if (r.shorts) {
    const sh = path.join(r.outDir, `${r.jobId}_short1.mp4`);
    const len = Math.min(r.shortsSeconds, total);
    await ffmpeg(["-ss", "0", "-t", String(len), "-i", final, "-vf", "crop=ih*9/16:ih,scale=1080:1920,fade=t=out:st=" + (len - 1) + ":d=1", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", sh]);
    shorts.push(sh);
  }
  progress(100);
  return { final, thumb, shorts, total };
}
