import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { blocks, appendAdts, pool, SR, FRAME } from "@/lib/server/audio-chunks";
import { ffmpeg, probeDuration } from "@/lib/server/media";

describe("audio blocks", () => {
  it("cover the whole length without gap or overlap, a little longer than the video", () => {
    for (const sec of [20, 600, 1500, 32400]) {
      const bs = blocks(sec);
      let f = 0;
      for (const b of bs) { expect(b.start).toBe(f * FRAME); expect(b.winStart).toBe((f - b.pre) * FRAME); f += b.frames; }
      const extra = (f * FRAME) / SR - sec;
      expect(extra).toBeGreaterThan(0.04); // one video frame at 24 fps, so -shortest never drops video
      expect(extra).toBeLessThan(0.1);
    }
    expect(blocks(32400)).toHaveLength(54);
  });

  it("joins encoded blocks frame by frame, and refuses a block that is too short", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "adts-"));
    const a = path.join(dir, "a.aac"), out = path.join(dir, "o.aac");
    await ffmpeg(["-f", "lavfi", "-i", "sine=f=440:d=5:r=48000", "-ac", "2", "-c:a", "aac", "-f", "adts", a]);
    const fd = fs.openSync(out, "w");
    appendAdts(a, fd, 10, 100); appendAdts(a, fd, 0, 50);
    fs.closeSync(fd);
    const m4a = path.join(dir, "o.m4a");
    await ffmpeg(["-i", out, "-c", "copy", "-bsf:a", "aac_adtstoasc", m4a]);
    expect(await probeDuration(m4a)).toBeCloseTo((150 * FRAME) / SR, 1);
    const fd2 = fs.openSync(path.join(dir, "x.aac"), "w");
    expect(() => appendAdts(a, fd2, 0, 9999)).toThrow(/too short/);
    fs.closeSync(fd2);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("stops starting new work after a failure", async () => {
    const seen: number[] = [];
    await expect(pool([1, 2, 3, 4], async (x) => { seen.push(x); if (x === 2) throw new Error("boom"); }, 1)).rejects.toThrow("boom");
    expect(seen).toEqual([1, 2]);
  });
});
