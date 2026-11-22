import { describe, it, expect, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { encodeArgs, ffmpegEncode, detectGpuEncoder, probeDuration } from "@/lib/server/media";

afterEach(() => { delete process.env.RENDER_ENCODER; });

describe("video encoder selection", () => {
  it("cpu mode always uses libx264; auto keeps 1080p on CPU", async () => {
    process.env.RENDER_ENCODER = "cpu";
    expect((await encodeArgs(3840)).name).toBe("libx264");
    process.env.RENDER_ENCODER = "auto";
    expect((await encodeArgs(1920)).name).toBe("libx264");
  });

  it("auto uses the GPU for 4K when one is present, and the encode works", async () => {
    const gpu = await detectGpuEncoder();
    const e = await encodeArgs(3840);
    expect(e.name).toBe(gpu ?? "libx264");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "enc-"));
    const out = path.join(dir, "o.mp4");
    const used = await ffmpegEncode(["-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=2", "-vf", "format=yuv420p"], [out], 3840);
    expect(["libx264", gpu]).toContain(used);
    expect(await probeDuration(out)).toBeCloseTo(2, 0);
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);
});

import { availableEncoders } from "@/lib/server/media";
describe("per-job render engine", () => {
  it("explicit choices win; a missing GPU falls back to CPU with a note", async () => {
    const av = await availableEncoders();
    expect((await encodeArgs(1920, 20, "cpu")).name).toBe("libx264");
    const amd = await encodeArgs(1920, 20, "amd");
    expect(amd.name).toBe(av.amd ? "h264_amf" : "libx264");
    if (!av.amd) expect(amd.note).toMatch(/not available/);
    const nv = await encodeArgs(3840, 20, "nvidia");
    expect(nv.name).toBe(av.nvidia ? "h264_nvenc" : "libx264");
    if (!av.nvidia) expect(nv.note).toMatch(/NVIDIA GPU encoder not available/);
  }, 30000);
});
