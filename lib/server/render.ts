import fs from "fs";
import path from "path";
import { ffmpeg, run, encodeArgs, probeDuration, probeHeight, filterScriptArgs, type EncoderPref } from "./media";
import { masterFilter, stereoStage, bedDrift, DEFAULT_MASTER, type Master } from "@/lib/sound-design";
import { shuffledBed, loudnessEnvelope, audibleRange } from "./audio-loop";
import { brandOverlay, fpath } from "./brand";
import { SR, FRAME, blocks, appendAdts, pool } from "./audio-chunks";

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
  /** channel watermark (name + logo file) shown for the whole video and on the Short */
  brand?: { name: string; logo: string | null; typed?: boolean };
}

/** Seeded RNG so a re-render of the same job gives identical trigger placement. */
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export async function render(r: RenderInput, log: (m: string) => void, progress: (p: number) => void) {
  const total = r.scenes.reduce((a, s) => a + s.seconds, 0);
  // clips smaller than the video (480p/768P AI clips) are upscaled with lanczos and lightly sharpened
  const vfFor = (srcH: number) => {
    const up = srcH > 0 && srcH < r.height;
    return `scale=${r.width}:${r.height}:force_original_aspect_ratio=increase${up ? ":flags=lanczos" : ""},crop=${r.width}:${r.height}${up ? ",unsharp=5:5:0.5:5:5:0" : ""},fps=${r.fps},format=yuv420p`;
  };
  // channel watermark, laid over AFTER the scene fades so it stays on screen without a blink at chapter changes
  const wm = r.brand ? await brandOverlay(r.dir, r.height, r.brand.name, r.brand.logo, r.brand.typed) : null;
  if (wm) log(`brand     → "${r.brand!.name}" + ${r.brand!.logo ? "channel logo" : "letter badge (no logo found)"}, bottom-right, whole video`);
  const withBrand = (chain: string) => (wm ? `movie='${fpath(wm.png)}'[wm];[in]${chain}[v];[v][wm]overlay=W-w-${wm.margin}:H-h-${wm.margin}:format=auto,format=yuv420p[out]` : chain);

  // 1) video. Each scene is a short seamless loop repeated for 20-30 min. Instead of re-encoding every frame of the
  //    whole scene, encode three small pieces once (fade-in head, one loop unit, fade-out tail) and repeat the unit
  //    with stream copy. Same pixels as a full encode, frame-exact length, seconds instead of ~20 min per 4K scene.
  //    Because the encode is cheap now, the CPU path uses the slower, more efficient x264 preset (smaller file, faster upload).
  let enc = await encodeArgs(r.width, 20, r.encoder, "slow");
  log(`encoder   → ${enc.name} (chosen: ${r.encoder || process.env.RENDER_ENCODER || "auto"})${enc.note ? ` ⚠ ${enc.note}` : ""}`);
  const loopScene = async (i: number, s: { clip: string; seconds: number }, args: string[]) => {
    const fps = r.fps, total = Math.round(s.seconds * fps), fade = Math.min(2, s.seconds / 4);
    const unitF = Math.round((await probeDuration(s.clip)) * fps);
    const vf = vfFor(await probeHeight(s.clip));
    const p = (n: string) => path.join(r.dir, `seg_${i}_${n}.mp4`);
    const piece = (out: string, frames: number, extra: string, loop: boolean) =>
      ffmpeg([...(loop ? ["-stream_loop", "-1"] : []), "-i", s.clip, "-an", "-vf", withBrand(`${vf}${extra}`), "-frames:v", String(frames), ...args, out]);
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

  // 2) audio: non-repeating beds (slow natural intensity drift) + randomly timed / placed triggers (+ optional whisper)
  const M = r.master ?? DEFAULT_MASTER;
  const seed = r.jobId.split("").reduce((a, c) => a + c.charCodeAt(0), 7);
  const beds: { file: string; len: number; db: number; drift: string }[] = [];
  for (const [k, b] of r.beds.entries()) {
    // a short AI clip looped for hours repeats the same drops every few seconds: rebuild it from random pieces
    // into a seamless loop of up to 10 minutes (the way a real recording never repeats)
    const unit = path.join(r.dir, `bedbank_${k}.wav`);
    if (!(fs.existsSync(unit) && fs.statSync(unit).size > 0)) {
      const u = await shuffledBed(b.file, unit, total, seed + k * 101);
      log(`audio     → bed ${k + 1}: ${u.event ? "sound events, whole" : "steady"} ${u.trimmed.start.toFixed(1)}-${u.trimmed.end.toFixed(1)}s → ${u.pieces} random pieces, ${Math.round(u.seconds)}s non-repeating loop`);
    }
    beds.push({ file: unit, len: Math.round((await probeDuration(unit)) * SR), db: b.db, drift: bedDrift(M.drift, seed + k * 31) });
  }
  const rand = rng(seed);
  // separate stream for per-hit variation, so trigger timing of earlier renders stays the same
  const vary = rng(r.jobId.split("").reduce((a, c) => a + c.charCodeAt(0), 11));
  const sources: { file: string; pre: string }[] = [];
  const hits: { src: number; at: number; end: number; chain: string }[] = [];
  for (const [k, t] of r.triggers.entries()) {
    const times: number[] = [];
    // guard against odd intervals from the AI Director (0 would loop forever, tiny ones would add thousands of hits)
    const min = Math.max(1, Number(t.min) || 60), max = Math.max(min + 1, Number(t.max) || min * 2);
    for (let at = min * rand(); at < total - 10 && times.length < 4000; at += min + rand() * (max - min)) times.push(at);
    if (!times.length) continue;
    // silence before/after the sound (common in downloaded or uploaded clips) is cut, so each hit starts on time
    const aud = audibleRange(await loudnessEnvelope(t.file, path.join(r.dir, `trig_env_${k}`)), 0.1);
    const src = sources.push({ file: t.file, pre: `atrim=${aud.start.toFixed(2)}:${aud.end.toFixed(2)},asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo,volume=${t.db}dB` }) - 1;
    for (const at of times) {
      // distance cue: some hits sit far away (air absorption = fewer highs, quieter, nearer the middle), the rest close and crisp
      const far = rand() < M.farShare;
      const dist = far ? `,lowpass=f=${Math.round(3500 + rand() * 3000)},volume=-${(3 + rand() * 4).toFixed(1)}dB` : "";
      // every hit a little different (one clip replayed for hours must not sound copy-pasted): pitch ±5%, level ±2.5 dB
      const pitch = 0.95 + vary() * 0.1, lvl = (vary() * 5 - 2.5).toFixed(1);
      const place = hitPlacement(t.pan ? rand() : 0.5, far);
      const s0 = Math.round(at * SR);
      hits.push({
        src, at: s0, end: s0 + Math.ceil(((aud.end - aud.start) / 0.94 + 0.2) * SR),
        chain: `asetrate=${Math.round(SR * pitch)},aresample=${SR},volume=${lvl}dB,pan=stereo|c0=${place.gl}*c0|c1=${place.gr}*c1${dist},adelay=${place.dl}S|${place.dr}S`,
      });
    }
    log(`ffmpeg    → trigger placed ×${times.length} (random interval ${min}-${max}s, each hit varied in pitch/level${t.pan ? ", placed left/right by level + time difference" : ""})`);
  }
  if (r.whisper) {
    const src = sources.push({ file: r.whisper, pre: `aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo` }) - 1;
    hits.push({ src, at: 4 * SR, end: Math.ceil((4.2 + (await probeDuration(r.whisper))) * SR), chain: "anull" });
  }
  // mastering: rumble high-pass, de-harsh EQ, optional warmth low-pass, then stereo like a real field recording:
  // bass mono (below 150 Hz both ears hear the same), highs decorrelated and wide
  const master = masterFilter(M);
  log(`master    → ${master.replace(/,/g, " · ")} · bass mono <150 Hz${M.width >= 1.15 ? " · highs decorrelated" : ""}${M.width !== 1 ? ` · width ${M.width}` : ""}`);
  const blks = blocks(total);
  const mixFile = (i: number) => path.join(r.dir, `mix_${i}.flac`), aacFile = (i: number) => path.join(r.dir, `mix_${i}.aac`);
  log(`ffmpeg    → mixing ${beds.length} bed(s) + ${hits.length} sound hits in ${blks.length} block(s), several at once`);
  let done = 0;
  await pool(blks, async (b) => {
    const inputs: string[] = [], graph: string[] = [], mix: string[] = [];
    let idx = 0;
    for (const bed of beds) {
      const off = b.winStart % bed.len;
      inputs.push("-stream_loop", "-1", "-i", bed.file);
      // the drift follows the video's clock, so it runs on smoothly from block to block
      graph.push(`[${idx}:a]aformat=sample_fmts=fltp:sample_rates=${SR}:channel_layouts=stereo,atrim=start_sample=${off}:end_sample=${off + b.winLen},asetpts=PTS-STARTPTS+${b.winStart / SR}/TB,volume=${bed.db}dB${bed.drift},asetpts=PTS-STARTPTS[b${idx}]`);
      mix.push(`[b${idx}]`); idx++;
    }
    const mine = hits.filter((h) => h.end > b.winStart && h.at < b.winStart + b.winLen);
    for (const src of Array.from(new Set(mine.map((h) => h.src)))) {
      const hs = mine.filter((h) => h.src === src);
      inputs.push("-i", sources[src].file);
      graph.push(`[${idx}:a]${sources[src].pre},asplit=${hs.length}${hs.map((_, k) => `[t${idx}_${k}]`).join("")}`);
      hs.forEach((h, k) => {
        const d = h.at - b.winStart;
        graph.push(`[t${idx}_${k}]${h.chain},${d >= 0 ? `adelay=${d}S|${d}S` : `atrim=start_sample=${-d},asetpts=PTS-STARTPTS`}[o${idx}_${k}]`);
        mix.push(`[o${idx}_${k}]`);
      });
      idx++;
    }
    graph.push(`anullsrc=r=${SR}:cl=stereo,atrim=end_sample=${b.winLen}[sil]`); mix.push("[sil]"); // fixes the block's length
    graph.push(`${mix.join("")}amix=inputs=${mix.length}:duration=longest:normalize=0,atrim=end_sample=${b.winLen},${master}[pre]`);
    graph.push(stereoStage(M, "pre", "aout"));
    const fc = path.join(r.dir, `audio_graph_${b.i}.txt`);
    fs.writeFileSync(fc, graph.join(";\n"));
    await ffmpeg([...inputs, ...(await filterScriptArgs(fc)), "-map", "[aout]", "-ar", String(SR), mixFile(b.i)]);
    fs.rmSync(fc, { force: true });
    progress(45 + (++done / blks.length) * 18);
  });
  // loudness: measure (EBU R128) over the whole length, then ONE linear gain to -14 LUFS. No compression: the natural
  // difference between quiet moments and loud events stays (real recordings have it). Only rare peaks above -2 dBFS are
  // caught by a limiter, at most 6 dB of it; if more would be needed the video stays a little quieter instead of being squashed.
  let stats = "";
  const mg = path.join(r.dir, "measure_graph.txt");
  fs.writeFileSync(mg, [
    ...blks.map((b) => `[${b.i}:a]atrim=start_sample=${b.pre * FRAME}:end_sample=${(b.pre + b.frames) * FRAME},asetpts=PTS-STARTPTS[m${b.i}]`),
    `${blks.map((b) => `[m${b.i}]`).join("")}concat=n=${blks.length}:v=0:a=1,ebur128=peak=true:framelog=quiet[mo]`,
  ].join(";\n"));
  await run("ffmpeg", ["-hide_banner", "-nostats", ...blks.flatMap((b) => ["-protocol_whitelist", "file,pipe", "-i", mixFile(b.i)]), ...(await filterScriptArgs(mg)), "-map", "[mo]", "-f", "null", "-"], (l) => { stats += l; });
  const last = (re: RegExp) => { const m = stats.match(re); return m ? Number(m[m.length - 1].replace(/[^\d.-]/g, "")) : NaN; };
  const inI = last(/\bI:\s+-?[\d.]+(?= LUFS)/g), inTp = last(/Peak:\s+-?[\d.]+(?= dBFS)/g), inLra = last(/LRA:\s+-?[\d.]+(?= LU\b)/g);
  const lg = loudnessGain(inI, inTp);
  log(`ffmpeg    → measured ${inI} LUFS, range ${inLra} LU, peak ${inTp} dBTP → gain ${lg.gain.toFixed(1)} dB${lg.limit ? `, limiter on peaks (≤${lg.over.toFixed(1)} dB)` : ""}, natural dynamics kept`);
  // YouTube recommends AAC-LC 384 kbps stereo, 48 kHz. Blocks are encoded in parallel and joined frame by frame.
  const audio = path.join(r.dir, "audio.aac");
  await pool(blks, async (b) => {
    await ffmpeg(["-i", mixFile(b.i), "-af", `volume=${lg.gain.toFixed(2)}dB${lg.limit ? ",alimiter=limit=0.794:attack=5:release=200:level=false:latency=true" : ""},aresample=${SR}`, "-c:a", "aac", "-b:a", "384k", "-f", "adts", aacFile(b.i)]);
    fs.rmSync(mixFile(b.i), { force: true });
  });
  const fd = fs.openSync(audio, "w");
  try { for (const b of blks) { appendAdts(aacFile(b.i), fd, b.pre, b.frames); fs.rmSync(aacFile(b.i), { force: true }); } }
  finally { fs.closeSync(fd); }
  progress(80);

  // 3) mux
  fs.mkdirSync(r.outDir, { recursive: true });
  const final = path.join(r.outDir, `${r.jobId}.mp4`);
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-i", audio, "-map", "0:v", "-map", "1:a", "-c", "copy", "-bsf:a", "aac_adtstoasc", "-shortest", "-movflags", "+faststart", final + ".part.mp4"]);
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
    // the centre crop cuts off the corner watermark: the Short gets its own, bottom centre above YouTube's caption area
    const swm = r.brand ? await brandOverlay(r.dir, 1920 * 0.75, r.brand.name, r.brand.logo, r.brand.typed) : null;
    const crop = "crop=ih*9/16:ih,scale=1080:1920";
    const svf = swm ? `movie='${fpath(swm.png)}'[wm];[in]${crop}[v];[v][wm]overlay=(W-w)/2:H*0.62,fade=t=out:st=${len - 1}:d=1[out]` : `${crop},fade=t=out:st=${len - 1}:d=1`;
    await ffmpeg(["-ss", String(from), "-t", String(len), "-i", final, "-vf", svf, "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", sh]);
    shorts.push(sh);
  }
  // the final file holds everything now: free several GB of intermediates (a resume re-uses the final file itself)
  for (const f of [audio, mg]) fs.rmSync(f, { force: true });
  progress(100);
  return { final, thumb, shorts, total };
}

/**
 * Where one trigger hit sits, like a real sound source reaching two ears: constant-power level difference plus a
 * small time difference (up to ~0.3 ms on the far ear). Never hard left/right (a real sound always reaches both
 * ears); far hits stay nearer the middle. `p` 0 = left, 1 = right. Delays in samples at 48 kHz.
 */
export function hitPlacement(p: number, far = false) {
  const q = 0.5 + (Math.min(1, Math.max(0, p)) - 0.5) * (far ? 0.3 : 0.6);
  const th = (q * Math.PI) / 2;
  const itd = Math.round(Math.abs(q - 0.5) * 2 * 0.00045 * 48000);
  return { gl: +(Math.SQRT2 * Math.cos(th)).toFixed(3), gr: +(Math.SQRT2 * Math.sin(th)).toFixed(3), dl: q > 0.5 ? itd : 0, dr: q < 0.5 ? itd : 0 };
}

/** One linear gain to -14 LUFS; limiter only for peaks above -2 dBFS, and never more than 6 dB of it. */
export function loudnessGain(inputI: number, inputTp: number, target = -14, ceiling = -2, maxLimit = 6) {
  if (!isFinite(inputI) || inputI < -70) return { gain: 0, limit: false, over: 0 };
  let gain = target - inputI;
  let over = (isFinite(inputTp) ? inputTp : -1) + gain - ceiling;
  if (over > maxLimit) { gain -= over - maxLimit; over = maxLimit; }
  return { gain, limit: over > 0, over: Math.max(0, over) };
}
