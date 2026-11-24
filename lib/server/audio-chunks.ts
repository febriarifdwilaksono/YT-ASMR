import fs from "fs";
import os from "os";

/**
 * Long audio in blocks. Mixing hours of sound in one ffmpeg graph uses one core and drags every trigger hit along for
 * the whole length (a 9-hour mix and master took about 100 minutes). Here each block is mixed and encoded on its own,
 * several at once, with only the hits that sound in it. Blocks overlap by PRE frames so filters, limiter and encoder
 * have settled before the part that is kept, and they start on AAC frame boundaries, so the encoded blocks can be
 * joined by plain stream copy. The audio is the same length and just as non-repeating as one long mix.
 */
export const SR = 48000, FRAME = 1024;
const BLOCK = 28125; // AAC frames = exactly 600 s
const PRE = 141;     // about 3 s

export interface Block { i: number; start: number; frames: number; pre: number; winStart: number; winLen: number }

/** Blocks covering `seconds`. Positions are in samples; `pre` = frames to drop at the start of the encoded block. */
export function blocks(seconds: number, block = BLOCK, pad = PRE): Block[] {
  const all = Math.ceil((seconds * SR) / FRAME);
  const out: Block[] = [];
  for (let f = 0, i = 0; f < all; f += block, i++) {
    // the last block is 3 frames (64 ms) longer, so the mux ends on the last video frame instead of dropping it
    const frames = all - f <= block ? all - f + 3 : block, pre = Math.min(pad, f);
    out.push({ i, start: f * FRAME, frames, pre, winStart: (f - pre) * FRAME, winLen: (pre + frames + pad) * FRAME });
  }
  return out;
}

/** Copy `count` ADTS frames of `input`, after skipping `skip`, onto the open file `fd`. */
export function appendAdts(input: string, fd: number, skip: number, count: number) {
  const b = fs.readFileSync(input);
  let p = 0, n = 0, from = -1;
  while (p + 7 <= b.length && n < skip + count) {
    if (b[p] !== 0xff || (b[p + 1] & 0xf0) !== 0xf0) throw new Error(`Broken AAC block ${input} at byte ${p}`);
    if (n === skip) from = p;
    p += ((b[p + 3] & 3) << 11) | (b[p + 4] << 3) | (b[p + 5] >> 5);
    n++;
  }
  if (n < skip + count || from < 0 || p > b.length) throw new Error(`AAC block ${input} is too short: ${n} of ${skip + count} frames`);
  fs.writeSync(fd, b.subarray(from, p));
}

/** Run `fn` for every item, several at a time; after a failure no new item starts and the error is thrown once all are done. */
export async function pool<T>(items: T[], fn: (x: T) => Promise<void>, workers = Math.min(8, Math.max(1, Math.floor(os.cpus().length / 2)))) {
  let next = 0, failed: unknown;
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, async () => {
    while (next < items.length && !failed) { try { await fn(items[next++]); } catch (e) { failed ??= e; } }
  }));
  if (failed) throw failed;
}
