import fs from "fs";
import path from "path";
import { spawn } from "child_process";

export const run = (bin: string, args: string[], onLine?: (l: string) => void) =>
  new Promise<void>((res, rej) => {
    const p = spawn(bin, args);
    let tail = "";
    p.stderr.on("data", (d) => { const s = d.toString(); tail = (tail + s).slice(-2000); onLine?.(s); });
    p.on("error", rej);
    p.on("close", (code) => (code === 0 ? res() : rej(new Error(`${bin} exited ${code}: ${tail.split("\n").slice(-4).join(" ")}`))));
  });
export const ffmpeg = (args: string[], onLine?: (l: string) => void) => run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], onLine);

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
