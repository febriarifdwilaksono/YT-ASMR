import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { ffmpeg, masterBlock, takeOrder, probeDuration, probeSize } from "@/lib/server/media";

describe("A/B master block", () => {
  it("alternates the takes evenly, never 3 in a row", () => {
    const o = takeOrder(12, 2).join("");
    expect(o.startsWith("01101001")).toBe(true);
    expect(o).not.toMatch(/000|111/);
    expect(takeOrder(12, 2).filter((x) => x).length).toBe(6);
  });
  it("joins takes of different sizes into one frame-exact loop in the first take's size", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "block-"));
    const a = path.join(dir, "a.mp4"), b = path.join(dir, "b.mp4"), out = path.join(dir, "o.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=6", "-c:v", "libx264", "-pix_fmt", "yuv420p", a]);
    await ffmpeg(["-f", "lavfi", "-i", "testsrc=s=432x248:r=30:d=5", "-c:v", "libx264", "-pix_fmt", "yuv420p", b]);
    const m = await masterBlock([a, b], out, 20);
    // ABBA: 6+5+5+6 s minus a 1 s crossfade per join (4, including end → start)
    expect(m.seconds).toBeCloseTo(18, 1);
    expect(await probeDuration(out)).toBeCloseTo(m.seconds, 1);
    expect(await probeSize(out)).toEqual({ w: 640, h: 360 });
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);
});
