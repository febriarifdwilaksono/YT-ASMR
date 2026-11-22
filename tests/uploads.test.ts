import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import { kindOf, newUploadId, sanitizeManual, uploadTarget, UPLOAD_DIR } from "@/lib/server/uploads";

const WS = "w_test_uploads";
const ids: Record<string, string> = {};

beforeAll(() => {
  for (const [k, name] of Object.entries({ vid: "a.mp4", img: "b.PNG", snd: "c.wav", snd2: "d.mp3" })) {
    ids[k] = newUploadId(name)!;
    fs.writeFileSync(uploadTarget(WS, ids[k]), "x");
  }
});
afterAll(() => fs.rmSync(`${UPLOAD_DIR}/${WS}`, { recursive: true, force: true }));

describe("uploads", () => {
  it("whitelists extensions and classifies kinds", () => {
    expect(newUploadId("evil.exe")).toBeNull();
    expect(kindOf(ids.vid)).toBe("video");
    expect(kindOf(ids.img)).toBe("image");
    expect(kindOf(ids.snd)).toBe("audio");
    expect(kindOf("../../etc/passwd")).toBeNull();
  });

  it("keeps only existing uploads of the right kind, in range, with clamped volume", () => {
    const m = sanitizeManual(WS, {
      scenes: { 0: ids.vid, 1: ids.img, 2: ids.snd, 9: ids.vid, 3: "0000000000000000.mp4" },
      beds: [{ id: ids.snd, db: -60 }, { id: ids.vid, db: -10 }],
      triggers: [{ id: ids.snd2 }],
      aiBeds: true,
    }, 4)!;
    expect(m.scenes).toEqual({ 0: ids.vid, 1: ids.img });
    expect(m.beds).toEqual([{ id: ids.snd, db: -40 }]);
    expect(m.triggers).toEqual([{ id: ids.snd2, db: -18 }]);
    expect(m.aiBeds).toBe(true);
  });

  it("returns undefined when nothing usable was sent", () => {
    expect(sanitizeManual(WS, { scenes: { 0: "nope.mp4" } }, 4)).toBeUndefined();
    expect(sanitizeManual("other_ws", { beds: [{ id: ids.snd }] }, 4)).toBeUndefined();
  });
});
