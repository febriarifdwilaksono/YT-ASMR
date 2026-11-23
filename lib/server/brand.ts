import fs from "fs";
import path from "path";
import { ffmpeg } from "./media";

/**
 * Channel watermark: the channel logo (round) with the channel name next to it, in the bottom-right corner for the
 * whole video. A small, constant personal mark like an editor adds by hand; it also makes the video clearly the
 * channel's own work (reused-content reviews look for that).
 */

/** Clean, readable UI font (not the heavy thumbnail font). */
export function brandFont() {
  const candidates = [
    process.env.BRAND_FONT || "",
    "C:/Windows/Fonts/seguisb.ttf", "C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf",
  ];
  return candidates.find((f) => f && fs.existsSync(f)) || null;
}

/** Sizes of the watermark for a video height: logo, name text, margin from the frame edge (all in pixels). */
export function brandLayout(height: number, name: string) {
  const logo = Math.round(height * 0.06 / 2) * 2;     // 4K: 130 px, 1080p: 64 px
  const font = Math.round(logo * 0.42);
  const gap = Math.round(logo * 0.25);
  const margin = Math.round(height * 0.035);
  const textW = Math.ceil(name.length * font * 0.56) + gap; // generous: the text is right-aligned against the logo
  return { logo, font, gap, margin, width: Math.ceil((textW + logo + 8) / 2) * 2, height: logo + 8 };
}

/**
 * Channel name as shown in the watermark: the brand part before a " - " / " | " / " · " tagline
 * ("Velvet Thunder - Rain & Sleep Sounds" → "Velvet Thunder"), no emoji, at most 28 characters (cut at a word).
 */
export function brandName(name: string, typed = false) {
  let clean = name.replace(/[\u0000-\u001f\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}️]/gu, "").replace(/\s+/g, " ").trim();
  const head = clean.split(/\s+[-|·•–—]\s+/)[0].trim();
  if (!typed && head.length >= 3) clean = head;
  if (clean.length <= (typed ? 40 : 28)) return clean;
  const cut = clean.slice(0, 28);
  return (cut.lastIndexOf(" ") > 12 ? cut.slice(0, cut.lastIndexOf(" ")) : cut).trimEnd() + "…";
}

/** YouTube avatar URLs carry their size (=s88-…); ask for a sharper 240 px version. */
export function avatarUrl(url: string) {
  return url.replace(/=s\d+(-|$)/, "=s240$1");
}

/** Escape a path for use inside an ffmpeg filter option value (single-quoted). */
export const fpath = (p: string) => p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");

/** Download the channel avatar into `dir`; null when there is none or it cannot be fetched. */
export async function fetchLogo(url: string | undefined, dir: string) {
  if (!url) return null;
  try {
    const res = await fetch(avatarUrl(url), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const f = path.join(dir, "brand_logo.img");
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
    return f;
  } catch { return null; }
}

/**
 * Make the transparent watermark PNG for a video `height` px tall. With no logo file, a round badge with the
 * channel's first letter stands in for it. Returns the PNG path.
 */
export async function brandOverlay(dir: string, height: number, name: string, logo: string | null, typed = false) {
  const label = brandName(name, typed) || "Channel";
  const L = brandLayout(height, label);
  const out = path.join(dir, `brand_${height}.png`);
  const font = brandFont();
  const ff = font ? `fontfile='${fpath(font)}':` : "";
  const nameFile = path.join(dir, `brand_name.txt`);
  fs.writeFileSync(nameFile, label);
  const initFile = path.join(dir, `brand_init.txt`);
  fs.writeFileSync(initFile, label.charAt(0).toUpperCase());
  const round = `format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-W/2+0.5,Y-H/2+0.5),W/2-1),alpha(X,Y),0)'`;
  const logoChain = logo
    ? `[1:v]scale=${L.logo}:${L.logo}:force_original_aspect_ratio=increase,crop=${L.logo}:${L.logo},${round}[lg]`
    : `color=c=0x2a3f5f:s=${L.logo}x${L.logo},drawtext=${ff}textfile='${fpath(initFile)}':fontsize=${Math.round(L.logo * 0.5)}:fontcolor=white:x=(w-text_w)/2:y=(h-text_h)/2,${round}[lg]`;
  const lx = L.width - L.logo - 4, ly = 4;
  const graph = [
    `color=c=black@0:s=${L.width}x${L.height},format=rgba[bg]`,
    logoChain,
    // thin white ring around the logo so it stays visible on dark and bright scenes
    `color=c=white:s=${L.logo + 4}x${L.logo + 4},${round}[ring]`,
    `[bg][ring]overlay=${lx - 2}:${ly - 2}[b1]`,
    `[b1][lg]overlay=${lx}:${ly}[b2]`,
    `[b2]drawtext=${ff}textfile='${fpath(nameFile)}':fontsize=${L.font}:fontcolor=white:shadowcolor=black@0.6:shadowx=2:shadowy=2:x=${lx - L.gap}-text_w:y=${ly}+(${L.logo}-text_h)/2,colorchannelmixer=aa=0.85[o]`,
  ];
  await ffmpeg(["-f", "lavfi", "-i", "nullsrc=s=16x16:d=0.04", ...(logo ? ["-i", logo] : []), "-filter_complex", graph.join(";"), "-map", "[o]", "-frames:v", "1", out]);
  for (const f of [nameFile, initFile]) fs.rmSync(f, { force: true });
  return { png: out, margin: L.margin };
}
