import { describe, it, expect } from "vitest";
import { sniff } from "@/lib/server/magic";
import { safeInputs } from "@/lib/server/media";

describe("upload content check", () => {
  it("recognises real media and rejects disguised text", () => {
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image");
    expect(sniff(Buffer.from("\x89PNG\r\n\x1a\n....", "latin1"))).toBe("image");
    expect(sniff(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"))).toBe("image");
    expect(sniff(Buffer.from("\0\0\0\x18ftypisom", "latin1"))).toBe("video");
    expect(sniff(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0]))).toBe("video");
    expect(sniff(Buffer.from("RIFF\0\0\0\0WAVEfmt ", "latin1"))).toBe("audio");
    expect(sniff(Buffer.from("ID3\x04", "latin1"))).toBe("audio");
    expect(sniff(Buffer.from("#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:0\n"))).toBeNull(); // HLS playlist renamed .jpg
    expect(sniff(Buffer.from("ffconcat version 1.0\nfile '/etc/passwd'"))).toBeNull();
  });
  it("restricts every ffmpeg input to local files", () => {
    expect(safeInputs(["-i", "a.mp4", "-f", "lavfi", "-i", "color=c=black", "-i", "b.wav", "out.mp4"]))
      .toEqual(["-protocol_whitelist", "file,pipe", "-i", "a.mp4", "-f", "lavfi", "-i", "color=c=black", "-protocol_whitelist", "file,pipe", "-i", "b.wav", "out.mp4"]);
  });
});
