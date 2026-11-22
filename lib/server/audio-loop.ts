import fs from "fs";
import { ffmpeg } from "./media";

/**
 * Turn a generated ambience clip into a loop unit that repeats without gaps or "breathing".
 *
 * AI sound clips (Suno Sounds) fade in over several seconds and fade out at the end. Looping them as they are gives
 * a dip in loudness at every repeat (hundreds of times in a 2-hour video). Here the loudness envelope is measured
 * in 100 ms windows, only the steady middle part is kept (within 6 dB of the clip's median level), and its end is
 * crossfaded into its start with an equal-power curve. Output length = steady part − crossfade.
 */
export async function seamlessBed(input: string, out: string) {
  const env = out + ".rms.txt";
  await ffmpeg(["-i", input, "-af", `aresample=48000,asetnsamples=n=4800,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file='${env.replace(/\\/g, "/").replace(/:/g, "\\:")}'`, "-f", "null", "-"]);
  const levels = fs.readFileSync(env, "utf8").split("\n").filter((l) => l.includes("RMS_level")).map((l) => Number(l.split("=")[1]));
  fs.rmSync(env, { force: true });
  const { start, end } = steadyRange(levels, 0.1);
  const len = end - start;
  const fade = Math.min(1.5, len / 4);
  await ffmpeg(["-i", input, "-filter_complex",
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${start.toFixed(3)}:${end.toFixed(3)},asetpts=PTS-STARTPTS,asplit[a][b];` +
    `[a]atrim=start=${fade.toFixed(3)},asetpts=PTS-STARTPTS[x];[b]atrim=end=${fade.toFixed(3)},asetpts=PTS-STARTPTS[y];` +
    `[x][y]acrossfade=d=${fade.toFixed(3)}:c1=qsin:c2=qsin[o]`, "-map", "[o]", "-c:a", "pcm_s16le", out + ".part.wav"]);
  fs.renameSync(out + ".part.wav", out);
  return { out, seconds: len - fade, trimmed: { start, end } };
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
