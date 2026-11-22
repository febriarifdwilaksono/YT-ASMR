import fs from "fs";
import path from "path";

/** Total bytes of a folder (recursive); 0 when it doesn't exist. */
export function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    try { n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; } catch { /* file vanished */ }
  }
  return n;
}

/** Free and total bytes of the disk that holds `dir`. */
export function diskSpace(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
  const s = fs.statfsSync(dir);
  return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
}

/**
 * Rough disk need of one render: the final file (≈1 MB/s at 1080p, ≈2 MB/s at 4K with the efficient encode),
 * the uncompressed mix (≈0.4 MB/s while rendering) and headroom.
 */
export function renderNeedBytes(seconds: number, width: number) {
  return seconds * (width > 2000 ? 2.2e6 : 1.1e6) + seconds * 0.4e6 + 1.5e9;
}

export const gb = (b: number) => `${(b / 1e9).toFixed(1)} GB`;
