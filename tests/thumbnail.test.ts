import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { ffmpeg } from "@/lib/server/media";
import { composeThumbnail, hookLines, subLine, thumbPrompt } from "@/lib/server/thumbnail";

describe("thumbnail design", () => {
  it("splits the hook into at most two balanced upper-case lines", () => {
    expect(hookLines("rain on tin roof")).toEqual(["RAIN ON", "TIN ROOF"]);
    expect(hookLines("Rain")).toEqual(["RAIN"]);
    expect(hookLines("  <storm>  #cabin ")).toEqual(["STORM CABIN"]);
  });
  it("sub line names the length and the benefit", () => {
    expect(subLine(120, "Nature & Weather")).toBe("2 HOURS · DEEP SLEEP");
    expect(subLine(60, "Sound Healing & Music")).toBe("1 HOUR · RELAX & HEAL");
  });
  it("prompt asks for thumbnail composition and no text", () => {
    const p = thumbPrompt("cabin window in a storm, no text, warm lamp");
    expect(p).toMatch(/negative space on the left third/);
    expect(p).toMatch(/No text/);
  });
  it("renders a 1280x720 JPEG with text, and without text", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-"));
    const base = path.join(dir, "base.png"), out = path.join(dir, "out.jpg"), plain = path.join(dir, "plain.jpg");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc2=s=1920x1080:d=1", "-frames:v", "1", base]);
    await composeThumbnail(base, out, hookLines("storm at the cabin"), subLine(120));
    await composeThumbnail(base, plain, []);
    for (const f of [out, plain]) {
      const wh = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]).stdout.toString().trim();
      expect(wh).toBe("1280,720");
    }
    expect(fs.readdirSync(dir).filter((f) => f.startsWith(".thumb_"))).toEqual([]); // temp text/graph files removed
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);
});
