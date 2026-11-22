import fs from "fs";
import path from "path";
import { ffmpeg } from "./media";

/**
 * YouTube thumbnail designer (1280x720 JPEG, the size YouTube shows everywhere).
 *
 * What makes a thumbnail work at the small size it is seen in (search results, the sidebar, a phone feed):
 * one clear subject, strong light/dark and warm/cool contrast, rich color, and at most 2-4 big words that can be read
 * at a glance. The AI image is asked to leave calm dark space on the left third; here the picture is color-graded
 * (contrast, saturation, sharpening, vignette), a soft dark gradient is laid over that left side, and the hook text is
 * set in a heavy condensed font with an outline and shadow, plus a smaller amber line (length · benefit) under it.
 */

/** The image prompt for a thumbnail base: the Director's idea plus composition rules for click-through. */
export function thumbPrompt(idea: string) {
  return `${idea.replace(/\b(no )?text\b[^,]*,?/gi, "").trim().replace(/[,.\s]+$/, "")}. YouTube thumbnail composition: one striking focal subject placed on the right two-thirds, calm dark uncluttered negative space on the left third, dramatic contrast between warm glowing light and cool deep blue shadows, rich saturated colors, crisp fine detail, shallow depth of field, cinematic photorealistic, 16:9. No text, no letters, no logo, no watermark, no people, no faces.`.slice(0, 1800);
}

/** Heavy display font available on this machine (Windows, Linux/Docker, macOS), or null to let ffmpeg pick. */
export function displayFont() {
  const candidates = [
    process.env.THUMB_FONT || "",
    "C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/ariblk.ttf", "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Impact.ttf", "/Library/Fonts/Impact.ttf",
  ];
  return candidates.find((f) => f && fs.existsSync(f)) || null;
}

/** Split the hook into at most 2 balanced lines (word boundaries), upper-case. */
export function hookLines(text: string, maxLine = 14) {
  const words = text.replace(/[#"<>]/g, "").replace(/\s+/g, " ").trim().toUpperCase().split(" ").filter(Boolean).slice(0, 6);
  if (!words.length) return [];
  const one = words.join(" ");
  if (one.length <= maxLine || words.length === 1) return [one];
  let best = [one], bestScore = Infinity;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
    const score = Math.max(a.length, b.length);
    if (score < bestScore) { bestScore = score; best = [a, b]; }
  }
  return best;
}

/** Sub line under the hook, e.g. "2 HOURS · DEEP SLEEP". */
export function subLine(durationMin: number, category?: string) {
  const len = durationMin >= 60 ? `${Math.round(durationMin / 60)} HOUR${durationMin >= 120 ? "S" : ""}` : `${durationMin} MIN`;
  const benefit = /music|healing/i.test(category || "") ? "RELAX & HEAL" : /study|focus|work/i.test(category || "") ? "FOCUS & STUDY" : /tactile|macro|food|cooking|satisf/i.test(category || "") ? "NO TALKING" : "DEEP SLEEP";
  return `${len} · ${benefit}`;
}

/** Escape a path for use inside an ffmpeg filter option value (single-quoted). */
const fpath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");

/**
 * Compose the final thumbnail from a base picture (AI image or a video frame) into `out` (JPEG 1280x720).
 * `lines` empty = picture only (graded, no text).
 */
export async function composeThumbnail(base: string, out: string, lines: string[], sub?: string) {
  const W = 1280, H = 720;
  const work = path.dirname(out);
  const font = displayFont();
  const ff = font ? `fontfile='${fpath(font)}':` : "";
  const longest = Math.max(1, ...lines.map((l) => l.length));
  const size = Math.round(Math.min(150, Math.max(70, 600 / (longest * 0.5)))); // Impact caps ≈ 0.5 em wide
  const lineGap = Math.round(size * 0.06);
  const blockH = lines.length * size + (lines.length - 1) * lineGap + (sub ? Math.round(size * 0.55) : 0);
  const top = Math.round((H - blockH) / 2);
  const tmp: string[] = [];
  const txt = (s: string, k: string) => { const f = path.join(work, `.thumb_${k}_${Date.now()}.txt`); fs.writeFileSync(f, s); tmp.push(f); return fpath(f); };

  const chain: string[] = [
    `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},eq=contrast=1.08:saturation=1.18:brightness=0.01,unsharp=5:5:0.7:5:5:0,vignette=angle=PI/5[img]`,
  ];
  if (lines.length) {
    chain.push(`color=c=black:s=${W}x${H},format=rgba,geq=r='0':g='0':b='0':a='255*0.8*pow(max(0\\,1-X/(W*0.62))\\,1.3)'[shade]`);
    chain.push(`[img][shade]overlay=0:0:format=auto[bg]`);
    let last = "bg";
    lines.forEach((l, i) => {
      const y = top + i * (size + lineGap);
      chain.push(`[${last}]drawtext=${ff}textfile='${txt(l, `l${i}`)}':fontsize=${size}:fontcolor=white:borderw=${Math.max(3, Math.round(size / 22))}:bordercolor=black@0.85:shadowcolor=black@0.55:shadowx=5:shadowy=5:x=64:y=${y}[t${i}]`);
      last = `t${i}`;
    });
    if (sub) {
      const y = top + lines.length * (size + lineGap) + Math.round(size * 0.08);
      const subSize = Math.round(size * 0.4);
      chain.push(`[${last}]drawbox=x=64:y=${y}:w=${Math.round(subSize * 2.2)}:h=${Math.max(4, Math.round(subSize / 7))}:color=0xFFB547@1:t=fill[bar]`);
      chain.push(`[bar]drawtext=${ff}textfile='${txt(sub, "sub")}':fontsize=${subSize}:fontcolor=0xFFD27A:borderw=2:bordercolor=black@0.8:shadowcolor=black@0.5:shadowx=3:shadowy=3:x=64:y=${y + Math.round(subSize * 0.45)}[out]`);
    } else chain.push(`[${last}]null[out]`);
  } else chain.push(`[img]null[out]`);

  const graph = path.join(work, `.thumb_graph_${Date.now()}.txt`);
  fs.writeFileSync(graph, chain.join(";\n")); tmp.push(graph);
  try {
    await ffmpeg(["-i", base, "-/filter_complex", graph, "-map", "[out]", "-frames:v", "1", "-q:v", "2", out + ".part.jpg"]);
    fs.renameSync(out + ".part.jpg", out);
  } finally { for (const f of tmp) fs.rmSync(f, { force: true }); }
  return out;
}

/** One frame's look, from ffmpeg signalstats + blurdetect: higher = better thumbnail picture. */
export function frameScore(m: Record<string, number>) {
  const yavg = m["lavfi.signalstats.YAVG"] ?? 0, low = m["lavfi.signalstats.YLOW"] ?? 0, high = m["lavfi.signalstats.YHIGH"] ?? 0;
  const sat = m["lavfi.signalstats.SATAVG"] ?? 0, blur = m["lavfi.blur"] ?? 5;
  const contrast = Math.max(0, high - low) / 255;        // light and dark in the same picture
  const color = Math.min(1, sat / 60);                    // rich color reads at small sizes
  const exposure = 1 - Math.min(1, Math.abs(yavg - 110) / 110); // not black, not washed out
  const sharp = 1 - Math.min(1, blur / 12);               // motion-blurred frames look cheap
  return +(contrast * 1 + color * 0.8 + exposure * 1.2 + sharp * 0.8).toFixed(4);
}

/**
 * The thumbnail picture is taken from the finished video itself (no outside or AI-generated image): 12 moments spread
 * over the video are scored on exposure, contrast, color and sharpness, and the best one is saved at 1920x1080.
 * `avoid` = seconds already used (the "new frame" button picks a different moment).
 */
export async function bestFrame(video: string, seconds: number, out: string, avoid: number[] = []) {
  const work = path.dirname(out);
  const n = 12, span = Math.max(1, seconds);
  let times = Array.from({ length: n }, (_, k) => Math.max(0.5, span * (0.06 + (0.88 * k) / (n - 1))));
  const far = times.filter((t) => avoid.every((a) => Math.abs(a - t) > Math.max(2, span * 0.04)));
  // every moment already offered: try the in-between moments instead
  times = far.length ? far : times.map((t) => Math.min(span - 0.5, t + (span * 0.44) / (n - 1)));
  let best = { at: times[0], score: -1 };
  for (const [k, at] of times.entries()) {
    const stats = path.join(work, `.frame_${k}_${Date.now()}.txt`);
    const rel = path.relative(process.cwd(), stats).split(path.sep).join("/"); // filter args can't hold a Windows drive colon
    try {
      await ffmpeg(["-ss", at.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=480:-2,signalstats,blurdetect=block_width=32:block_height=32,metadata=print:file=${rel}`, "-f", "null", "-"]);
      const m: Record<string, number> = {};
      for (const line of fs.readFileSync(stats, "utf8").split(/\r?\n/)) { const [key, v] = line.split("="); if (v !== undefined && isFinite(+v)) m[key] = +v; }
      const score = frameScore(m);
      if (score > best.score) best = { at, score };
    } catch { /* unreadable moment: skip it */ }
    finally { fs.rmSync(stats, { force: true }); }
  }
  await ffmpeg(["-ss", best.at.toFixed(2), "-i", video, "-frames:v", "1", "-vf", "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080", "-q:v", "2", out]);
  return best;
}
