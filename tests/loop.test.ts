import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { ffmpeg, seamlessLoop, probeDuration } from "@/lib/server/media";

describe("seamless video loop", () => {
  it("turns an 8 s clip into a 7 s loop whose end crossfades into its start", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "loop-"));
    const src = path.join(dir, "src.mp4"), out = path.join(dir, "loop.mp4");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=30:d=8", "-c:v", "libx264", "-pix_fmt", "yuv420p", src]);
    expect(await probeDuration(src)).toBeCloseTo(8, 1);
    const r = await seamlessLoop(src, out);
    expect(r.seconds).toBeCloseTo(7, 1);
    expect(await probeDuration(out)).toBeCloseTo(7, 1);
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);
});
