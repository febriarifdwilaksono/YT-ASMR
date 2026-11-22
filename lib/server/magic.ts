import fs from "fs";

/**
 * What a file really is, from its first bytes (not its name or Content-Type). Uploads are only handed to ffmpeg
 * when the bytes match the expected kind: a text playlist (HLS/concat) renamed to .jpg/.mp4 could otherwise make
 * ffmpeg open other local files.
 */
export type SniffKind = "image" | "video" | "audio";

export function sniff(h: Buffer): SniffKind | null {
  const at = (o: number, s: string) => h.length >= o + s.length && h.toString("latin1", o, o + s.length) === s;
  if (h.length >= 3 && h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "image"; // JPEG
  if (at(0, "\x89PNG\r\n\x1a\n")) return "image";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image";
  if (at(4, "ftyp")) return "video"; // mp4/mov/m4v, and m4a (same container: see sniffMatches)
  if (at(4, "moov") || at(4, "mdat") || at(4, "wide") || at(4, "free")) return "video"; // older QuickTime
  if (h.length >= 4 && h.readUInt32BE(0) === 0x1a45dfa3) return "video"; // Matroska / WebM
  if (at(0, "RIFF") && at(8, "WAVE")) return "audio";
  if (at(0, "ID3") || at(0, "OggS") || at(0, "fLaC") || at(0, "ADIF")) return "audio";
  if (h.length >= 2 && h[0] === 0xff && (h[1] & 0xe0) === 0xe0) return "audio"; // MP3 / AAC (ADTS) frame sync
  return null;
}

export function sniffFile(file: string): SniffKind | null {
  const fd = fs.openSync(file, "r");
  try { const b = Buffer.alloc(32); const n = fs.readSync(fd, b, 0, 32, 0); return sniff(b.subarray(0, n)); }
  finally { fs.closeSync(fd); }
}

/** An m4a is an mp4 container: accept either for audio and video uploads. */
export function sniffMatches(file: string, want: SniffKind) {
  const got = sniffFile(file);
  return got === want || (got === "video" && want === "audio") || (got === "audio" && want === "video");
}
