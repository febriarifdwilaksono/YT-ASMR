import fs from "fs";
import path from "path";
import { spawn, execFile } from "child_process";
import { promisify } from "util";
import { trackChild } from "./job-context";

export const run = (bin: string, args: string[], onLine?: (l: string) => void) =>
  new Promise<void>((res, rej) => {
    const p = spawn(bin, args);
    trackChild(p); // Stop button ends it
    let tail = "";
    p.stderr.on("data", (d) => { const s = d.toString(); tail = (tail + s).slice(-2000); onLine?.(s); });
    p.on("error", rej);
    p.on("close", (code) => (code === 0 ? res() : rej(new Error(`${bin} exited ${code}: ${tail.split("\n").slice(-4).join(" ")}`))));
  });
/** Every input may only be read from local files / pipes: a crafted playlist can't make ffmpeg fetch URLs (SSRF). */
export const safeInputs = (args: string[]) => args.flatMap((a, i) => (a === "-i" && args[i - 1] !== "lavfi" ? ["-protocol_whitelist", "file,pipe", a] : [a]));
export const ffmpeg = (args: string[], onLine?: (l: string) => void) => run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...safeInputs(args)], onLine);

/* ---------- video encoder: CPU (libx264), AMD GPU (AMF), NVIDIA GPU (NVENC), Intel (QSV) ---------- */
type GpuEncoder = "h264_nvenc" | "h264_amf" | "h264_qsv";
export type EncoderPref = "auto" | "cpu" | "amd" | "nvidia";
const PREF_TO: Record<"amd" | "nvidia", GpuEncoder> = { amd: "h264_amf", nvidia: "h264_nvenc" };
const probes = new Map<GpuEncoder, Promise<boolean>>();
/** Whether a hardware encoder actually works on this machine (driver + GPU present). Probed once per encoder. */
export function encoderWorks(e: GpuEncoder) {
  // a failed probe is forgotten after a minute (driver busy / waking up), a working one is remembered
  if (!probes.has(e)) probes.set(e, ffmpeg(["-f", "lavfi", "-i", "color=c=black:s=256x144:d=0.5:r=24", "-pix_fmt", "yuv420p", "-c:v", e, "-f", "null", "-"]).then(() => true, () => { setTimeout(() => probes.delete(e), 60e3); return false; }));
  return probes.get(e)!;
}
/** Which render engines this machine can use (for the Studio selector). */
export async function availableEncoders() {
  const [amd, nvidia, intel] = await Promise.all([encoderWorks("h264_amf"), encoderWorks("h264_nvenc"), encoderWorks("h264_qsv")]);
  return { cpu: true, amd, nvidia, intel };
}
/** First working GPU encoder (NVIDIA, AMD, Intel). */
export async function detectGpuEncoder(): Promise<GpuEncoder | null> {
  for (const e of ["h264_nvenc", "h264_amf", "h264_qsv"] as GpuEncoder[]) if (await encoderWorks(e)) return e;
  return null;
}
const GPU_ARGS: Record<GpuEncoder, (q: number) => string[]> = {
  h264_amf: (q) => ["-c:v", "h264_amf", "-quality", "balanced", "-rc", "cqp", "-qp_i", String(q), "-qp_p", String(q + 2)],
  h264_nvenc: (q) => ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", String(q + 1), "-b:v", "0"],
  h264_qsv: (q) => ["-c:v", "h264_qsv", "-global_quality", String(q + 1)],
};
/**
 * Encoder args. pref (per job) wins over RENDER_ENCODER (env). auto = GPU for 4K, CPU for <=1080p (measured faster);
 * cpu = libx264; amd / nvidia = that GPU, falling back to CPU if it isn't available.
 */
export async function encodeArgs(width: number, q = 20, pref?: EncoderPref, cpuPreset?: string) {
  const mode = (pref || process.env.RENDER_ENCODER || "auto").toLowerCase();
  const cpu = ["-c:v", "libx264", "-preset", cpuPreset || (width > 2000 ? "medium" : "veryfast"), "-crf", String(q)];
  const onCpu = (note?: string) => ({ name: "libx264", args: cpu, cpu, note });
  if (mode === "cpu") return onCpu();
  if (mode === "amd" || mode === "nvidia") {
    const e = PREF_TO[mode];
    return (await encoderWorks(e)) ? { name: e as string, args: GPU_ARGS[e](q), cpu, note: undefined } : onCpu(`${mode.toUpperCase()} GPU encoder not available on this machine, using CPU`);
  }
  const g = await detectGpuEncoder();
  if (!g || (mode !== "gpu" && width <= 2000)) return onCpu();
  return { name: g as string, args: GPU_ARGS[g](q), cpu, note: undefined };
}
/** Run an encode with the chosen encoder; if the GPU encoder fails, redo it on the CPU. Returns the encoder used. */
export async function ffmpegEncode(pre: string[], post: string[], width: number, log?: (m: string) => void, q = 20, pref?: EncoderPref) {
  const e = await encodeArgs(width, q, pref);
  try { await ffmpeg([...pre, ...e.args, ...post]); return e.name; }
  catch (err) {
    if (e.name === "libx264") throw err;
    log?.(`encoder   ⚠ ${e.name} failed (${(err as Error).message.slice(0, 120)}), retrying on CPU`);
    await ffmpeg([...pre, ...e.cpu, ...post]);
    return "libx264";
  }
}

async function download(url: string, out: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download ${r.status} ${url}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return out;
}

/* ---------- fal.ai queue API ---------- */
async function fal<T>(model: string, input: object, key: string, log: (m: string) => void): Promise<T> {
  const h = { Authorization: `Key ${key}`, "Content-Type": "application/json" };
  const sub = await fetch(`https://queue.fal.run/${model}`, { method: "POST", headers: h, body: JSON.stringify(input) });
  if (!sub.ok) throw new Error(`fal ${model} ${sub.status}: ${(await sub.text()).slice(0, 200)}`);
  const { status_url, response_url } = await sub.json();
  for (let i = 0; i < 360; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await (await fetch(status_url, { headers: h })).json();
    if (st.status === "COMPLETED") return (await fetch(response_url, { headers: h })).json();
    if (st.status === "FAILED" || st.error) throw new Error(`fal ${model} failed: ${JSON.stringify(st).slice(0, 200)}`);
    if (i % 6 === 0) log(`fal       … ${model} ${st.status}`);
  }
  throw new Error(`fal ${model} timed out`);
}

const PALETTES = [["0x0b1d3a", "0x274b7a"], ["0x2a1206", "0x8a3b12"], ["0x061f1a", "0x1f6e5a"], ["0x1a0b2e", "0x5a2a8a"], ["0x101418", "0x3a4552"], ["0x2a0a1a", "0x7a2a4a"]];

export async function makeKeyframe(prompt: string, i: number, dir: string, falKey: string | undefined, model: string, log: (m: string) => void) {
  const out = path.join(dir, `key_${i}.jpg`);
  if (falKey) {
    const r = await fal<{ images: { url: string }[] }>(model, { prompt, aspect_ratio: "16:9", output_format: "jpeg", enable_safety_checker: true }, falKey, log);
    return { file: await download(r.images[0].url, out), url: r.images[0].url };
  }
  const [a, b] = PALETTES[i % PALETTES.length];
  await ffmpeg(["-f", "lavfi", "-i", `gradients=s=1280x720:c0=${a}:c1=${b}:n=2:seed=${i + 3}`, "-frames:v", "1", out]);
  return { file: out, url: "" };
}

/** Duration of a media file in seconds (ffprobe), or 0 if it can't be read. */
export async function probeDuration(file: string): Promise<number> {
  const out = await new Promise<string>((res) => {
    const p = spawn("ffprobe", ["-v", "error", "-protocol_whitelist", "file,pipe", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
    let o = "";
    p.stdout.on("data", (d) => { o += d.toString(); });
    p.on("error", () => res(""));
    p.on("close", () => res(o));
  });
  const d = parseFloat(out.trim());
  return isFinite(d) ? d : 0;
}

/** Length of the video stream itself (an uploaded clip can carry a longer audio track than picture). */
export async function probeVideoDuration(file: string): Promise<number> {
  const out = await new Promise<string>((res) => {
    const p = spawn("ffprobe", ["-v", "error", "-protocol_whitelist", "file,pipe", "-select_streams", "v:0", "-show_entries", "stream=duration,nb_frames,r_frame_rate", "-of", "json", file]);
    let o = "";
    p.stdout.on("data", (d) => { o += d.toString(); });
    p.on("error", () => res(""));
    p.on("close", () => res(o));
  });
  try {
    const s = JSON.parse(out).streams?.[0] || {};
    const d = parseFloat(s.duration);
    if (isFinite(d) && d > 0) return d;
    const [n, den] = String(s.r_frame_rate || "0/1").split("/").map(Number);
    if (Number(s.nb_frames) > 0 && n > 0) return Number(s.nb_frames) / (n / (den || 1));
  } catch { /* fall through */ }
  return probeDuration(file);
}

/** ffmpeg writes to a temp name and the file is renamed when complete, so a crash never leaves a half file that looks done. */
async function atomicOut(out: string, make: (tmp: string) => Promise<unknown>) {
  const tmp = out.replace(/(\.\w+)$/, ".part$1"); // clip_0.mp4 → clip_0.part.mp4 (keeps the extension ffmpeg needs)
  if (tmp === out) throw new Error(`atomicOut: no file extension in ${out}`);
  await make(tmp);
  fs.renameSync(tmp, out);
}

/**
 * Make a short clip loop seamlessly: its last second is crossfaded into its first second, so when the renderer
 * repeats it (hundreds of times for a 1-2 hour video) there is no visible jump. Output is (length - fade) seconds.
 */
export async function seamlessLoop(input: string, out: string) {
  const L = await probeVideoDuration(input);
  if (L < 2) { await atomicOut(out, (tmp) => ffmpeg(["-i", input, "-an", "-vf", "fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", tmp])); return { out, seconds: L }; }
  const F = Math.min(1, L / 4);
  await atomicOut(out, (tmp) => ffmpeg(["-i", input, "-an", "-filter_complex",
    `[0:v]fps=24,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p,split=2[a][b];[a]trim=start=${F},setpts=PTS-STARTPTS[main];[b]trim=start=0:end=${F},setpts=PTS-STARTPTS[head];[main][head]xfade=transition=fade:duration=${(F - 2 / 24).toFixed(3)}:offset=${(L - 2 * F).toFixed(3)}[v]`,
    "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", tmp]));
  return { out, seconds: L - F };
}

/** Order of takes in a master block: A B B A B A A B … (Thue-Morse): balanced, never the same take 3× in a row. */
export function takeOrder(n: number, takes: number) {
  return Array.from({ length: n }, (_, i) => { let x = i, ones = 0; while (x) { ones += x & 1; x >>= 1; } return ones % takes; });
}

/**
 * Master block: several takes of one scene (Klip A, Klip B) alternated into a loop of about `target` seconds, every
 * join crossfaded, and the end crossfaded into the start, so repeating the block shows no jump. All takes start and
 * end on the same keyframe, so the crossfades are nearly invisible. Other takes are fitted to the first one's size.
 */
export async function masterBlock(takes: string[], out: string, target = 60) {
  const [first] = takes;
  const lens = await Promise.all(takes.map(probeVideoDuration));
  const { w, h } = await probeSize(first);
  if (!w || lens.some((l) => l < 2)) return seamlessLoop(first, out);
  const F = Math.min(1, ...lens.map((l) => l / 4));
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
  const order = takeOrder(Math.max(takes.length, 2 * Math.round(target / (mean - F) / 2)), takes.length);
  // whole frames: offsets computed from rounded lengths stay exact over the whole chain
  const fps = 24, frames = lens.map((l) => Math.floor(l * fps)), fF = Math.round(F * fps);
  const uses = (k: number) => order.filter((x) => x === k).length + (k === order[0] ? 1 : 0);
  const graph = takes.map((_, k) => `[${k}:v]fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,format=yuv420p,trim=end_frame=${frames[k]},setpts=PTS-STARTPTS,split=${uses(k)}${Array.from({ length: uses(k) }, (_, u) => `[s${k}_${u}]`).join("")}`);
  const used = takes.map(() => 0);
  const take = (k: number) => `[s${k}_${used[k]++}]`;
  graph.push(`${take(order[0])}trim=start_frame=${fF},setpts=PTS-STARTPTS,fps=${fps}[x0]`);
  let len = frames[order[0]] - fF;
  order.slice(1).forEach((k, j) => {
    graph.push(`[x${j}]${take(k)}xfade=transition=fade:duration=${fF / fps}:offset=${((len - fF) / fps).toFixed(4)}[x${j + 1}]`);
    len += frames[k] - fF;
  });
  graph.push(`${take(order[0])}trim=end_frame=${fF},setpts=PTS-STARTPTS,fps=${fps}[head]`);
  // the closing fade is complete 2 frames before the end, so the last frame flows into the first one
  graph.push(`[x${order.length - 1}][head]xfade=transition=fade:duration=${((fF - 2) / fps).toFixed(4)}:offset=${((len - fF) / fps).toFixed(4)}[v]`);
  await atomicOut(out, (tmp) => ffmpeg([...takes.flatMap((t) => ["-i", t]), "-an", "-filter_complex", graph.join(";"), "-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", tmp]));
  return { out, seconds: len / fps, order: order.map((k) => "AB"[k]).join("") };
}

/**
 * Free "camera" motion for a still image: slow zoom + drift on a sine cycle that returns exactly to its start
 * after 20 s, so the renderer can loop it for hours without a visible seam. No API cost.
 */
export async function stillToLoop(image: string, out: string, width = 1920, height = 1080, pref?: EncoderPref) {
  const T = 480; // frames = 20 s at 24 fps, one full sine period
  await atomicOut(out, (tmp) => ffmpegEncode(["-loop", "1", "-i", image,
    "-vf", `scale=${width * 2}:-2,zoompan=z='1.07+0.035*sin(2*PI*on/${T})':x='(iw-iw/zoom)/2+(iw/zoom)*0.012*sin(2*PI*on/${T})':y='(ih-ih/zoom)/2+(ih/zoom)*0.008*cos(2*PI*on/${T})':d=1:s=${width}x${height}:fps=24,format=yuv420p`,
    "-frames:v", String(T)], [tmp], width, undefined, 18, pref));
  return out;
}

export async function makeClip(motion: string, key: { file: string; url: string }, i: number, dir: string, falKey: string | undefined, model: string, log: (m: string) => void) {
  const out = path.join(dir, `clip_${i}.mp4`);
  if (falKey && key.url) {
    const r = await fal<{ video: { url: string } }>(model, { prompt: motion, image_url: key.url, duration: "10", aspect_ratio: "16:9" }, falKey, log);
    return download(r.video.url, out);
  }
  const [a, b] = PALETTES[i % PALETTES.length];
  // offline stand-in: slowly drifting gradient + film grain, 8s
  await ffmpeg(["-f", "lavfi", "-i", `gradients=s=1280x720:c0=${a}:c1=${b}:n=3:speed=0.004:seed=${i + 3}:d=8:r=24`, "-vf", "noise=alls=6:allf=t", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", out]);
  return out;
}

/* ---------- ElevenLabs ---------- */
export async function makeSfx(prompt: string, seconds: number, name: string, dir: string, key: string | undefined, kind: "bed" | "trigger") {
  const out = path.join(dir, `${name}.mp3`);
  if (key) {
    const r = await fetch("https://api.elevenlabs.io/v1/sound-generation", {
      method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ text: prompt, duration_seconds: Math.min(22, seconds), prompt_influence: 0.45 }),
    });
    if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
    return out;
  }
  const src = kind === "bed" ? `anoisesrc=c=brown:a=0.35:d=${seconds}` : `anoisesrc=c=pink:a=0.5:d=${seconds}`;
  const fx = kind === "bed" ? "lowpass=f=1800,aformat=channel_layouts=stereo" : `afade=t=in:d=0.3,afade=t=out:st=${seconds - 1.2}:d=1.2,highpass=f=600,aformat=channel_layouts=stereo`;
  await ffmpeg(["-f", "lavfi", "-i", src, "-af", fx, "-ar", "44100", out]);
  return out;
}

export async function makeWhisper(text: string, dir: string, key: string | undefined, voiceId = "EXAVITQu4vr4xnSDxMaL") {
  if (!key || !text) return null;
  const out = path.join(dir, "whisper.mp3");
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: "POST", headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.35, similarity_boost: 0.8, style: 0.2 } }),
  });
  if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}`);
  fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return out;
}

/** Size of a video in pixels (0 if unknown). */
export async function probeSize(file: string) {
  try {
    const { stdout } = await promisify(execFile)("ffprobe", ["-v", "error", "-protocol_whitelist", "file,pipe", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]);
    const [w, h] = stdout.trim().split(",").map((x) => Math.floor((parseInt(x) || 0) / 2) * 2);
    return { w: w || 0, h: h || 0 };
  } catch { return { w: 0, h: 0 }; }
}
/** Height of a video in pixels (0 if unknown). */
export const probeHeight = async (file: string) => (await probeSize(file)).h;

/** ffmpeg 7+ reads a filter graph from a file with "-/filter_complex FILE"; older versions use "-filter_complex_script FILE"
 *  (deprecated in 7, removed later). Detected once from `ffmpeg -version`. */
let ffmpegMajor: number | null = null;
export async function filterScriptArgs(file: string) {
  if (ffmpegMajor === null) {
    try { const { stdout } = await promisify(execFile)("ffmpeg", ["-version"]); ffmpegMajor = Number(stdout.match(/ffmpeg version n?(\d+)/)?.[1] ?? 6); }
    catch { ffmpegMajor = 6; }
  }
  return ffmpegMajor >= 7 ? ["-/filter_complex", file] : ["-filter_complex_script", file];
}

