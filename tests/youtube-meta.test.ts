import { describe, it, expect } from "vitest";
import { cleanTitle, cleanDescription, cleanTags, cutBytes, chapterBlock, withChapters } from "@/lib/youtube-meta";
import { steadyRange } from "@/lib/server/audio-loop";
import { nextPrimeTime } from "@/lib/schedule";

describe("YouTube metadata limits", () => {
  it("titles: no < >, max 100 characters, never empty", () => {
    expect(cleanTitle("Rain <Sleep> ")).toBe("Rain Sleep");
    expect(Array.from(cleanTitle("😴".repeat(150))).length).toBe(100);
    expect(cleanTitle("<>")).toBe("Ambient sounds");
  });
  it("descriptions: max 5000 bytes (UTF-8), no < >", () => {
    const d = cleanDescription("a<b>c " + "é".repeat(4000));
    expect(Buffer.byteLength(d, "utf8")).toBeLessThanOrEqual(5000);
    expect(d).not.toMatch(/[<>]/);
    expect(cutBytes("abc", 10)).toBe("abc");
  });
  it("tags: 500 characters in total incl. commas and quotes for tags with spaces, deduped", () => {
    const tags = cleanTags([...Array.from({ length: 80 }, (_, i) => `rain sounds for sleep ${i}`), "Rain", "rain", "a,b", "<x>"]);
    const used = tags.reduce((a, t, i) => a + t.length + (t.includes(" ") ? 2 : 0) + (i ? 1 : 0), 0);
    expect(used).toBeLessThanOrEqual(500);
    expect(tags.filter((t) => t.toLowerCase() === "rain").length).toBeLessThanOrEqual(1);
    expect(tags.some((t) => /[<>,]/.test(t))).toBe(false);
  });
  it("chapters: 00:00 first, ascending, only when ≥3 parts of ≥10 s; replaces AI-written timestamps", () => {
    expect(chapterBlock([{ title: "A", seconds: 1800 }, { title: "B", seconds: 1800 }, { title: "C", seconds: 1800 }, { title: "D", seconds: 1800 }]))
      .toBe("Chapters\n00:00 A\n30:00 B\n1:00:00 C\n1:30:00 D");
    expect(chapterBlock([{ title: "A", seconds: 60 }, { title: "B", seconds: 60 }])).toBe("");
    const out = withChapters("Relax.\n\nChapters:\n00:00:00 - Wrong\n00:35:00 - Wrong too\n\nDisclaimer.", [{ title: "Porch", seconds: 1800 }, { title: "Window", seconds: 1800 }, { title: "Bed", seconds: 1800 }]);
    expect(out).not.toMatch(/Wrong/);
    expect(out).toMatch(/Disclaimer\.\n\nChapters\n00:00 Porch\n30:00 Window\n1:00:00 Bed$/);
  });
});

describe("seamless ambience bed", () => {
  it("keeps only the steady part of a clip that fades in and out", () => {
    const lv = [-80, -60, -45, -35, -25, ...Array(60).fill(-15), -20, -30, -45, -70];
    const r = steadyRange(lv, 0.1);
    expect(r.start).toBeCloseTo(0.5, 5); // first window within 6 dB of the median (-15)
    expect(r.end).toBeCloseTo(6.6, 5);   // the -20 window still counts, -30 does not
  });
  it("falls back to the whole clip when it is silent", () => {
    expect(steadyRange(Array(20).fill(-90), 0.1)).toEqual({ start: 0, end: 2 });
  });
});

describe("prime-time slot", () => {
  it("is 21:00 in New York and at least an hour ahead", () => {
    const from = new Date("2026-11-22T12:00:00Z");
    const at = nextPrimeTime(21, "America/New_York", from);
    expect(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(at)).toBe("21");
    expect(at.getTime() - from.getTime()).toBeGreaterThan(36e5);
    const next = nextPrimeTime(21, "America/New_York", new Date(at.getTime() + 2 * 36e5));
    expect(next.getTime() - at.getTime()).toBe(864e5); // the following slot is the next day
  });
});
