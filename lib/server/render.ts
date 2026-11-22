import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { ffmpeg, run, encodeArgs, probeDuration, type EncoderPref } from "./media";
import { masterFilter, DEFAULT_MASTER, type Master } from "@/lib/sound-design";
import { seamlessBed } from "./audio-loop";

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
  /** automatic mastering for the niche (lib/sound-design.ts) */
  master?: Master;
  /** render engine chosen for the job */
  encoder?: EncoderPref;
}

/** Seeded RNG so a re-render of the same job gives identical trigger placement. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export async function render(r: RenderInput, log: (m: string) => void, progress: (p: number) => void) {
  const total = r.scenes.reduce((a, s) => a + s.seconds, 0);
  const vf = `scale=${r.width}:${r.height}:force_original_aspect_ratio=increase,crop=${r.width}:${r.height},fps=${r.fps},format=yuv420p`;

  // 1) video. Each scene is a short seamless loop repeated for 20-30 min. Instead of re-encoding every frame of the
  //    whole scene, encode three small pieces once (fade-in head, one loop unit, fade-out tail) and repeat the unit
  //    with stream copy. Same pixels as a full encode, frame-exact length, seconds instead of ~20 min per 4K scene.
  //    Because the encode is cheap now, the CPU path uses the slower, more efficient x264 preset (smaller file, faster upload).
  let enc = await encodeArgs(r.width, 20, r.encoder, "slow");
  log(`encoder   → ${enc.name} (chosen: ${r.encoder || process.env.RENDER_ENCODER || "auto"})${enc.note ? ` ⚠ ${enc.note}` : ""}`);
  const loopScene = async (i: number, s: { clip: string; seconds: number }, args: string[]) => {
    const fps = r.fps, total = Math.round(s.seconds * fps), fade = Math.min(2, s.seconds / 4);
    const unitF = Math.round((await probeDuration(s.clip)) * fps);
    const p = (n: string) => path.join(r.dir, `seg_${i}_${n}.mp4`);
    const piece = (out: string, frames: number, extra: string, loop: boolean) =>
      ffmpeg([...(loop ? ["-stream_loop", "-1"] : []), "-i", s.clip, "-an", "-vf", `${vf}${extra}`, "-frames:v", String(frames), ...args, out]);
    const headUnits = unitF > 0 ? Math.max(1, Math.ceil((fade * fps) / unitF)) : 0;
    const body = headUnits ? Math.floor((total - headUnits * unitF - fade * fps) / unitF) : -1;
    if (unitF < fps || body < 1) { // too short to split: encode the scene in one go
      await piece(p("all"), total, `,fade=t=in:d=${fade},fade=t=out:st=${(s.seconds - fade).toFixed(3)}:d=${fade}`, true);
      return [p("all")];
    }
    const tailF = total - headUnits * unitF - body * unitF;
    await piece(p("head"), headUnits * unitF, `,fade=t=in:d=${fade}`, true);
    await piece(p("unit"), unitF, "", false);
    await piece(p("tail"), tailF, `,fade=t=out:st=${(tailF / fps - fade).toFixed(3)}:d=${fade}`, true);
    return [p("head"), ...Array<string>(body).fill(p("unit")), p("tail")];
  };
  const encodeScenes = async (args: string[]) => {
    const parts: string[] = [];
    for (const [i, s] of r.scenes.entries()) {
      log(`ffmpeg    → scene ${i + 1}: loop ${s.seconds}s @ ${r.width}x${r.height}`);
      parts.push(...(await loopScene(i, s, args)));
      progress(((i + 1) / r.scenes.length) * 45);
    }
    return parts;
  };
  let parts: string[];
  try { parts = await encodeScenes(enc.args); }
  catch (err) {
    if (enc.name === "libx264") throw err;
    // every piece must come from the same encoder to be joined without re-encoding, so redo all scenes on the CPU
    log(`encoder   ⚠ ${enc.name} failed (${(err as Error).message.slice(0, 120)}), redoing the scenes on CPU`);
    enc = { ...enc, name: "libx264", args: enc.cpu };
    parts = await encodeScenes(enc.cpu);
  }
  const list = path.join(r.dir, "segs.txt");
  fs.writeFileSync(list, parts.map((f) => `file '${f.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  // (the pieces are joined straight into the final file at the mux step: no extra multi-GB video.mp4 copy on disk)

  // 2) audio: looped beds + randomly timed / panned triggers (+ optional whisper) → loudnorm -14 LUFS
  const inputs: string[] = [];
  const graph: string[] = [];
  const mix: string[] = [];
  let idx = 0;
  for (const [k, b] of r.beds.entries()) {
    // AI ambience clips fade in/out: loop only their steady middle, end crossfaded into start (no dips at each repeat)
    const unit = path.join(r.dir, `bedloop_${k}.wav`);
    if (!(fs.existsSync(unit) && fs.statSync(unit).size > 0)) {
      const u = await seamlessBed(b.file, unit);
      log(`audio     → bed ${k + 1}: steady ${u.trimmed.start.toFixed(1)}-${u.trimmed.end.toFixed(1)}s → ${u.seconds.toFixed(1)}s seamless loop`);
    }
    inputs.push("-stream_loop", "-1", "-i", unit);
    graph.push(`[${idx}:a]atrim=0:${total},aformat=channel_layouts=stereo,volume=${b.db}dB[b${idx}]`); mix.push(`[b${idx}]`); idx++;
  }
  const rand = rng(r.jobId.split("").reduce((a, c) => a + c.charCodeAt(0), 7));
  // separate stream for per-hit variation, so trigger timing of earlier renders stays the same
  const vary = rng(r.jobId.split("").reduce((a, c) => a + c.charCodeAt(0), 11));
  for (const t of r.triggers) {
    const times: number[] = [];
    // guard against odd intervals from the AI Director (0 would loop forever, tiny ones would add thousands of streams)
    const min = Math.max(1, Number(t.min) || 60), max = Math.max(min + 1, Number(t.max) || min * 2);
    for (let at = min * rand(); at < total - 10 && times.length < 400; at += min + rand() * (max - min)) times.push(at);
    if (!times.length) continue;
    inputs.push("-i", t.file);
    const src = idx++;
    graph.push(`[${src}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${t.db}dB,asplit=${times.length}${times.map((_, k) => `[t${src}_${k}]`).join("")}`);
    const farShare = (r.master ?? DEFAULT_MASTER).farShare;
    times.forEach((at, k) => {
      const p = t.pan ? rand() : 0.5;
      const ms = Math.round(at * 1000);
      // distance cue: some hits sit far away (air absorption = fewer highs, quieter), the rest stay close and crisp
      const far = rand() < farShare;
      const dist = far ? `,lowpass=f=${Math.round(3500 + rand() * 3000)},volume=-${(3 + rand() * 4).toFixed(1)}dB` : "";
      // every hit a little different (one clip replayed for hours must not sound copy-pasted): pitch ±5%, level ±2.5 dB
      const pitch = 0.95 + vary() * 0.1, lvl = (vary() * 5 - 2.5).toFixed(1);
      const hit = `asetrate=${Math.round(48000 * pitch)},aresample=48000,volume=${lvl}dB,`;
      graph.push(`[t${src}_${k}]${hit}pan=stereo|c0=${(1.6 * (1 - p)).toFixed(2)}*c0|c1=${(1.6 * p).toFixed(2)}*c1${dist},adelay=${ms}|${ms}[o${src}_${k}]`);
      mix.push(`[o${src}_${k}]`);
    });
    log(`ffmpeg    → trigger placed ×${times.length} (random interval ${min}-${max}s, each hit varied in pitch/level${t.pan ? "/pan" : ""})`);
  }
  if (r.whisper) {
    inputs.push("-i", r.whisper);
    graph.push(`[${idx}:a]aformat=channel_layouts=stereo,adelay=4000|4000[w]`); mix.push("[w]"); idx++;
  }
  // mastering: rumble high-pass, de-harsh EQ, optional warmth low-pass, stereo width (loudness/true-peak below)
  const master = masterFilter(r.master ?? DEFAULT_MASTER);
  graph.push(`${mix.join("")}amix=inputs=${mix.length}:duration=longest:normalize=0,atrim=0:${total},${master}[aout]`);
  log(`master    → ${master.replace(/,/g, " · ")}`);
  const fc = path.join(r.dir, "audio_graph.txt");
  fs.writeFileSync(fc, graph.join(";\n"));
  const mixed = path.join(r.dir, "mix.flac");
  log(`ffmpeg    → mixing ${mix.length} audio streams`);
  await ffmpeg([...inputs, ...(await filterScriptArgs(fc)), "-map", "[aout]", "-ar", "48000", mixed]);
  // two-pass EBU R128: measure, then apply linear normalization to hit -14 LUFS precisely
  const target = "I=-14:TP=-1.5:LRA=11";
  let stats = "";
  await run("ffmpeg", ["-hide_banner", "-protocol_whitelist", "file,pipe", "-i", mixed, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], (l) => { stats += l; });
  const m = JSON.parse(stats.slice(stats.lastIndexOf("{"), stats.lastIndexOf("}") + 1));
  log(`ffmpeg    → measured ${m.input_i} LUFS → normalizing to -14 LUFS (2-pass)`);
  const audio = path.join(r.dir, "audio.m4a");
  await ffmpeg(["-i", mixed, "-af", `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`, "-c:a", "aac", "-b:a", "384k", audio]); // YouTube recommends AAC-LC 384 kbps stereo, 48 kHz
  progress(80);

  // 3) mux
  fs.mkdirSync(r.outDir, { recursive: true });
  const final = path.join(r.outDir, `${r.jobId}.mp4`);
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-shortest", "-movflags", "+faststart", final + ".part.mp4"]);
  fs.renameSync(final + ".part.mp4", final); // never leave a half-written final that a resume would trust
  for (const f of new Set(parts)) fs.rmSync(f, { force: true }); // the pieces live inside the final file now
  progress(90);

  // 4) thumbnail frame (1280x720 = YouTube's thumbnail size, well under the upload limit) + vertical Short from the first scene
  const thumb = path.join(r.outDir, `${r.jobId}.jpg`);
  await ffmpeg(["-ss", String(Math.min(8, total / 2)), "-i", final, "-frames:v", "1", "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720", "-q:v", "2", thumb]);
  const shorts: string[] = [];
  if (r.shorts) {
    const sh = path.join(r.outDir, `${r.jobId}_short1.mp4`);
    const len = Math.min(r.shortsSeconds, total);
    const from = Math.max(0, Math.min(3, total - len)); // skip the chapter fade-in so the Short does not open on black
    await ffmpeg(["-ss", String(from), "-t", String(len), "-i", final, "-vf", "crop=ih*9/16:ih,scale=1080:1920,fade=t=out:st=" + (len - 1) + ":d=1", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", sh]);
    shorts.push(sh);
  }
  // the final file holds everything now: free several GB of intermediates (a resume re-uses the final file itself)
  for (const f of [mixed, audio]) fs.rmSync(f, { force: true });
  progress(100);
  return { final, thumb, shorts, total };
}
