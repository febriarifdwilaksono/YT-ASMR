import fs from "fs";
import { ffmpeg, filterScriptArgs } from "./media";

/** Loudness envelope of a clip: dB per 100 ms window. */
export async function loudnessEnvelope(input: string, tmp: string) {
  const env = tmp + ".rms.txt";
  await ffmpeg(["-i", input, "-af", `aresample=48000,asetnsamples=n=4800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file='${env.replace(/\\/g, "/").replace(/:/g, "\\:")}'`, "-f", "null", "-"]);
  const levels = fs.readFileSync(env, "utf8").split("\n").filter((l) => l.includes("RMS_level")).map((l) => Number(l.split("=")[1]));
  fs.rmSync(env, { force: true });
  return levels;
}

/** Seconds of the clip's steady middle part (see steadyRange). */
async function steadyPart(input: string, out: string) {
  return steadyRange(await loudnessEnvelope(input, out), 0.1);
}
/**
 * Turn a generated ambience clip into a loop unit that repeats without gaps or "breathing".
 *
 * AI sound clips (Suno Sounds) fade in over several seconds and fade out at the end. Looping them as they are gives
 * a dip in loudness at every repeat (hundreds of times in a 2-hour video). Here the loudness envelope is measured
 * in 100 ms windows, only the steady middle part is kept (within 6 dB of the clip's median level), and its end is
 * crossfaded into its start with an equal-power curve. Output length = steady part − crossfade.
 */
export async function seamlessBed(input: string, out: string) {
  const { start, end } = await steadyPart(input, out);
  const len = end - start;
  const fade = Math.min(1.5, len / 4);
  await ffmpeg(["-i", input, "-filter_complex",
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${start.toFixed(3)}:${end.toFixed(3)},asetpts=PTS-STARTPTS,asplit[a][b];` +
    `[a]atrim=start=${fade.toFixed(3)},asetpts=PTS-STARTPTS[x];[b]atrim=end=${fade.toFixed(3)},asetpts=PTS-STARTPTS[y];` +
    `[x][y]acrossfade=d=${fade.toFixed(3)}:c1=qsin:c2=qsin[o]`, "-map", "[o]", "-c:a", "pcm_s16le", out + ".part.wav"]);
  fs.renameSync(out + ".part.wav", out);
  return { out, seconds: len - fade, trimmed: { start, end } };
}

/** Small seeded random generator (same job = same bed on a re-render). */
function seeded(seed: number) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Where each piece of a non-repeating bed comes from. A real recording never repeats; a 12-20 s AI clip looped for
 * hours repeats the same drops/crackles every few seconds and the ear learns the pattern. So the bed is rebuilt from
 * random pieces of the clip's steady part (random start, 45-100% of the part long, some with left/right swapped),
 * joined with equal-power crossfades, in an order that never shows the same piece twice in a row.
 * `event` clips (a thunder roll, a gust, a wave: a sound that rises and fades) are not cut into short pieces, so
 * every piece keeps its natural rise and fall: 85-100% of the clip, longer crossfades.
 * Covers `seconds` (+ `fade` before and after so the result can be crossfaded into its own start).
 */
export function bedPieces(len: number, seconds: number, seed: number, event = false) {
  const rnd = seeded(seed);
  const fade = Math.min(event ? 2.5 : 1.5, len / 4);
  const minLen = Math.min(len, Math.max(3 * fade, len * (event ? 0.85 : 0.45)));
  const pieces: { at: number; from: number; dur: number; swap: boolean }[] = [];
  let at = 0, lastFrom = -1;
  while (at < seconds + 2 * fade && pieces.length < 2000) {
    const dur = minLen + rnd() * (len - minLen);
    let from = rnd() * (len - dur);
    if (lastFrom >= 0 && Math.abs(from - lastFrom) < len * 0.15 && len - dur > len * 0.3) from = (from + len * 0.37) % (len - dur); // not the same piece again
    pieces.push({ at, from, dur, swap: rnd() < 0.5 });
    lastFrom = from; at += dur - fade;
  }
  return { fade, pieces };
}

/**
 * A clip that is one or more sound events rather than a steady wash: its loud and quiet moments differ by more than
 * 12 dB (10th vs 90th percentile of the audible 100 ms windows). Steady rain or fire ≈ 3-6 dB; a thunder roll ≈ 18 dB.
 */
export function isEventClip(levels: number[]) {
  const a = levels.filter((v) => isFinite(v) && v > -60).sort((x, y) => x - y);
  if (a.length < 20) return false;
  return a[Math.floor(a.length * 0.9)] - a[Math.floor(a.length * 0.1)] > 12;
}

/** Seconds [start, end) where a clip is audible (> -60 dBFS), with `tail` s kept after the last audible window. */
export function audibleRange(levels: number[], win: number, tail = 0.3) {
  const idx = levels.map((v, i) => [v, i] as const).filter(([v]) => isFinite(v) && v > -60).map(([, i]) => i);
  if (!idx.length) return { start: 0, end: levels.length * win };
  return { start: idx[0] * win, end: Math.min(levels.length * win, (idx[idx.length - 1] + 1) * win + tail) };
}

/**
 * Non-repeating bed: the clip re-sequenced from random pieces (see bedPieces) into a seamless loop of up to
 * 10 minutes. A 2-9 hour video then repeats only every 10 minutes, and never with an audible pattern.
 * Steady clips use their steady middle part; event clips keep the whole audible sound (rise and natural tail),
 * only the silence before and after is cut.
 */
export async function shuffledBed(input: string, out: string, total: number, seed: number) {
  const levels = await loudnessEnvelope(input, out);
  const event = isEventClip(levels);
  const { start, end } = event ? audibleRange(levels, 0.1, 0) : steadyRange(levels, 0.1);
  const len = end - start;
  const bank = Math.max(10, Math.min(total, 600));
  const { fade, pieces } = bedPieces(len, bank, seed, event);
  const f = fade.toFixed(3);
  const g: string[] = [`[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=${start.toFixed(3)}:${end.toFixed(3)},asetpts=PTS-STARTPTS,asplit=${pieces.length}${pieces.map((_, k) => `[s${k}]`).join("")}`];
  pieces.forEach((p, k) => {
    const ms = Math.round(p.at * 1000);
    g.push(`[s${k}]atrim=${p.from.toFixed(3)}:${(p.from + p.dur).toFixed(3)},asetpts=PTS-STARTPTS${p.swap ? ",pan=stereo|c0=c1|c1=c0" : ""},afade=t=in:d=${f}:curve=qsin,afade=t=out:st=${(p.dur - fade).toFixed(3)}:d=${f}:curve=qsin,adelay=${ms}|${ms}[p${k}]`);
  });
  // skip the first fade (only one piece playing there), then crossfade the end into the start: seamless loop of `bank` s
  g.push(`${pieces.map((_, k) => `[p${k}]`).join("")}amix=inputs=${pieces.length}:normalize=0:duration=longest,atrim=${f}:${(bank + 2 * fade).toFixed(3)},asetpts=PTS-STARTPTS,asplit[a][b]`);
  g.push(`[a]atrim=start=${f},asetpts=PTS-STARTPTS[x];[b]atrim=end=${f},asetpts=PTS-STARTPTS[y];[x][y]acrossfade=d=${f}:c1=qsin:c2=qsin[o]`);
  const script = out + ".graph.txt";
  fs.writeFileSync(script, g.join(";\n"));
  try { await ffmpeg(["-i", input, ...(await filterScriptArgs(script)), "-map", "[o]", "-c:a", "pcm_s16le", out + ".part.wav"]); }
  finally { fs.rmSync(script, { force: true }); }
  fs.renameSync(out + ".part.wav", out);
  return { out, seconds: bank, pieces: pieces.length, event, trimmed: { start, end } };
}

/**
 * Seconds [start, end) of the steady part of a loudness envelope (dB per window of `win` s).
 * Steady = within 6 dB of the median of the audible windows. Falls back to the audible part when the steady part
 * is shorter than 3 s (very dynamic clips), and to the whole clip when nothing is audible.
 */
export function steadyRange(levels: number[], win: number) {
  const total = levels.length * win;
  const audible = levels.map((v, i) => [v, i] as const).filter(([v]) => isFinite(v) && v > -60);
  if (audible.length < 10) return { start: 0, end: total };
  const sorted = audible.map(([v]) => v).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const steady = audible.filter(([v]) => v >= median - 6).map(([, i]) => i);
  let s = steady[0], e = steady[steady.length - 1] + 1;
  if ((e - s) * win < 3) { s = audible[0][1]; e = audible[audible.length - 1][1] + 1; }
  return { start: s * win, end: e * win };
}
