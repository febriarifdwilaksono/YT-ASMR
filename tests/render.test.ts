import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { ffmpeg, probeDuration } from "@/lib/server/media";
import { render } from "@/lib/server/render";

const frames = (f: string) => Number(spawnSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", f]).stdout.toString().trim());
const decodeErrors = (f: string) => spawnSync("ffmpeg", ["-v", "error", "-i", f, "-f", "null", "-"]).stderr.toString().trim();

describe("render (loop pieces joined by stream copy)", () => {
  it("builds a frame-exact video from short loops, mixes audio and cuts a Short", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "render-"));
    const out = path.join(dir, "out");
    const clip = path.join(dir, "clip.mp4"), clip2 = path.join(dir, "clip2.mp4"), bed = path.join(dir, "bed.wav"), trig = path.join(dir, "trig.wav");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
    await ffmpeg(["-f", "lavfi", "-i", "testsrc=s=640x360:r=24:d=0.5", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip2]); // shorter than 1 s: single-encode path
    await ffmpeg(["-f", "lavfi", "-i", "anoisesrc=c=brown:a=0.3:d=4", "-ac", "2", bed]);
    await ffmpeg(["-f", "lavfi", "-i", "sine=f=800:d=1", "-ac", "2", trig]);
    const logs: string[] = [];
    const r = await render({
      dir, outDir: out, jobId: "job_test",
      scenes: [{ clip, seconds: 57 }, { clip: clip2, seconds: 7 }], // 64 s = a whole number of AAC frames
      beds: [{ file: bed, db: -6 }], triggers: [{ file: trig, db: -12, min: 3, max: 5, pan: true }],
      width: 640, height: 360, fps: 24, shorts: true, shortsSeconds: 5, encoder: "cpu",
    }, (m) => logs.push(m), () => {});
    expect(r.total).toBe(64);
    expect(frames(r.final)).toBe(64 * 24);
    expect(await probeDuration(r.final)).toBeCloseTo(64, 0);
    expect(decodeErrors(r.final)).toBe("");
    expect(fs.existsSync(r.thumb)).toBe(true);
    expect(await probeDuration(r.shorts[0])).toBeCloseTo(5, 0);
    expect(fs.readdirSync(dir).filter((f) => /^seg_\d+_/.test(f))).toEqual([]); // pieces cleaned up
    fs.rmSync(dir, { recursive: true, force: true });
  }, 120000);
});

import { brandName, brandLayout, avatarUrl } from "@/lib/server/brand";
describe("channel watermark", () => {
  it("shows the brand part of the channel name", () => {
    expect(brandName("Velvet Thunder - Rain & Sleep Sounds")).toBe("Velvet Thunder");
    expect(brandName("Calm Cove | ASMR")).toBe("Calm Cove");
    expect(brandName("🌧️ Rainy Nights 🌙")).toBe("Rainy Nights");
    expect(brandName("The Very Long Sleepy Rain Channel Name Here")).toBe("The Very Long Sleepy Rain…");
  });
  it("scales with the video height", () => {
    expect(brandLayout(2160, "Velvet Thunder").logo).toBe(130);
    expect(brandLayout(1080, "Velvet Thunder").logo).toBe(64);
  });
  it("asks YouTube for a sharper avatar", () => {
    expect(avatarUrl("https://yt3.ggpht.com/abc=s88-c-k-c0x00ffffff-no-rj")).toBe("https://yt3.ggpht.com/abc=s240-c-k-c0x00ffffff-no-rj");
  });
});
describe("typed watermark name", () => {
  it("keeps a typed name as written (emoji removed, up to 40 characters)", () => {
    expect(brandName("Velvet Thunder - Rain & Sleep", true)).toBe("Velvet Thunder - Rain & Sleep");
    expect(brandName("🌧️ Velvet Thunder", true)).toBe("Velvet Thunder");
  });
});
