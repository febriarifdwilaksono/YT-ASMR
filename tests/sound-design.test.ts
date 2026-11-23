import { describe, it, expect } from "vitest";
import { enhanceSoundPrompt, directorSoundBrief, profileFor, CATEGORY_PROFILES, SOUND_PROMPT_MAX, signatureFirst, signatureWords } from "@/lib/sound-design";
import { NICHES, CATEGORIES } from "@/lib/niches";

describe("sound design", () => {
  it("has a profile for every niche category", () => {
    for (const c of CATEGORIES) expect(CATEGORY_PROFILES[c], c).toBeTruthy();
    for (const n of NICHES.slice(0, 50)) expect(profileFor(n.name).label).toBeTruthy();
  });

  it("keeps the concept's own words, removes mic jargon, adds no generic niche sounds", () => {
    const raw = "Large rain drops ticking on a flat weathered slate roof, 1-2 m from the listener, close-miked ORTF pair with wind protection, proximity effect, crisp transients";
    const out = enhanceSoundPrompt(raw, "Rain and Thunderstorm Sounds", "bed");
    expect(out.startsWith("Large rain drops ticking on a flat weathered slate roof")).toBe(true);
    expect(out).not.toMatch(/ORTF|close-miked|proximity|1-2 m|wind protection/i);
    expect(out).not.toMatch(/thunder/i); // no niche template glued onto every layer
    expect(out).toMatch(/seamless/);
    expect(out).toMatch(/no music, no voices/);
    expect(out.length).toBeLessThanOrEqual(SOUND_PROMPT_MAX);
  });

  it("uses one-shot language for triggers and stays within the limit", () => {
    const t = enhanceSoundPrompt("two hollow bamboo stems knocking together, 6-10 m away in the forest", "Rain Sounds", "trigger");
    expect(t).toMatch(/one single natural event with uneven texture and a natural decay/);
    expect(t).not.toMatch(/seamless|6-10 m/);
    expect(enhanceSoundPrompt("x".repeat(470), "Rain Sounds", "bed").length).toBeLessThanOrEqual(SOUND_PROMPT_MAX);
  });

  it("puts the concept's signature bed on top instead of a generic rain wash", () => {
    const concept = "Rain on a traditional bamboo gazebo with a thatched palm-leaf roof beside a tranquil pond. 4 scenes: gazebo, pond, path, roof";
    const beds = [
      { layer_name: "rain wash", elevenlabs_sfx_prompt: "steady soft rain falling far away", volume_db: -7 },
      { layer_name: "thatch roof", elevenlabs_sfx_prompt: "rain pattering on a thatched palm-leaf roof", volume_db: -10 },
    ];
    expect(signatureFirst(beds, concept, "Rain Sounds")).toEqual({ from: "rain wash", to: "thatch roof" });
    expect(beds[1].volume_db).toBe(-7);
    expect(signatureFirst(beds, concept, "Rain Sounds")).toBeNull(); // already right
    expect(signatureWords(concept, "Rain Sounds")).toEqual(expect.arrayContaining(["bamboo", "gazebo", "thatched", "palm", "pond"]));
  });

  it("director brief asks for a concept-specific palette in plain words", () => {
    const b = directorSoundBrief("Rain and Thunderstorm Sounds");
    expect(b).toMatch(/SOUND IDENTITY/);
    expect(b).toMatch(/SIGNATURE/);
    expect(b).toMatch(/NO microphone or engineering terms/);
  });
});

import { masterFor, masterFilter } from "@/lib/sound-design";
describe("auto mastering", () => {
  it("keeps sub-bass for nature, cuts rumble harder for whisper, never widens whisper", () => {
    expect(masterFor("Rain and Thunderstorm Sounds").hp).toBe(20);
    const w = masterFor("Ear-to-Ear Whispering");
    expect(w.hp).toBe(60);
    expect(masterFilter(w)).not.toMatch(/extrastereo/);
    expect(masterFilter(masterFor("Rain Sounds"))).toMatch(/^highpass=f=20:p=2,equalizer=f=4200/);
  });
});

describe("sound layer budget 1-4", () => {
  it("splits the budget: accents before extra beds", async () => {
    const { soundPlan, soundLayerCount } = await import("@/lib/sound-design");
    expect([1, 2, 3, 4].map(soundPlan)).toEqual([{ beds: 1, triggers: 0 }, { beds: 1, triggers: 1 }, { beds: 1, triggers: 2 }, { beds: 2, triggers: 2 }]);
    expect([undefined, 0, 9, "3"].map(soundLayerCount)).toEqual([2, 2, 2, 3]);
  });
  it("caps a 10-layer plan to the chosen count, keeping the loudest bed", async () => {
    const { capSoundLayers } = await import("@/lib/sound-design");
    const mk = () => ({
      continuous_bed: [{ n: "a", volume_db: -14 }, { n: "sig", volume_db: -6 }, { n: "c", volume_db: -10 }, { n: "d", volume_db: -20 }],
      random_triggers: ["t1", "t2", "t3", "t4", "t5", "t6"],
    });
    const two = mk(); expect(capSoundLayers(two, 2)).toBe(8);
    expect(two.continuous_bed.map((b) => b.n)).toEqual(["sig"]); expect(two.random_triggers).toEqual(["t1"]);
    const one = mk(); capSoundLayers(one, 1); expect(one.continuous_bed.map((b) => b.n)).toEqual(["sig"]); expect(one.random_triggers).toEqual([]);
    const four = mk(); capSoundLayers(four, 4); expect(four.continuous_bed.map((b) => b.n)).toEqual(["sig", "c"]); expect(four.random_triggers).toEqual(["t1", "t2"]);
  });
  it("fewer beds than planned: triggers fill the budget", async () => {
    const { capSoundLayers } = await import("@/lib/sound-design");
    const aa = { continuous_bed: [] as { volume_db: number }[], random_triggers: [1, 2, 3] };
    capSoundLayers(aa, 2); expect(aa.random_triggers).toEqual([1, 2]);
  });
  it("brief states the exact budget", async () => {
    const { soundPlanBrief } = await import("@/lib/sound-design");
    expect(soundPlanBrief(1)).toMatch(/exactly 1 paid sound generation/);
    expect(soundPlanBrief(1)).toMatch(/none \(empty array\)/);
    expect(soundPlanBrief(4)).toMatch(/exactly 2 layers/);
  });
});

import { videoDurationMin } from "../lib/plans";
describe("video duration 1-9 hours", () => {
  it("accepts whole hours up to 9", () => {
    expect(videoDurationMin(60)).toBe(60);
    expect(videoDurationMin(540)).toBe(540);
    expect(videoDurationMin("300")).toBe(300);
  });
  it("falls back to 2 hours for anything else", () => {
    for (const v of [0, 30, 90, 600, -60, "x", undefined]) expect(videoDurationMin(v)).toBe(120);
  });
});

import { stereoStage, bedDrift } from "@/lib/sound-design";
import { bedPieces, isEventClip, audibleRange } from "@/lib/server/audio-loop";
import { hitPlacement, loudnessGain } from "@/lib/server/render";
describe("field-recording realism", () => {
  it("rebuilds a bed from random pieces that cover the whole loop without repeating in a row", () => {
    const { fade, pieces } = bedPieces(18, 600, 42);
    expect(pieces[0].at).toBe(0);
    const last = pieces[pieces.length - 1];
    expect(last.at + last.dur).toBeGreaterThanOrEqual(600 + 2 * fade);
    for (const [k, p] of pieces.entries()) {
      expect(p.from).toBeGreaterThanOrEqual(0);
      expect(p.from + p.dur).toBeLessThanOrEqual(18 + 1e-9);
      expect(p.dur).toBeGreaterThan(2 * fade);
      if (k) expect(p.at).toBeCloseTo(pieces[k - 1].at + pieces[k - 1].dur - fade, 6); // equal-power overlap = no dips
    }
    for (let k = 1; k < pieces.length; k++) expect(Math.abs(pieces[k].from - pieces[k - 1].from) > 0.01 || pieces[k].swap !== pieces[k - 1].swap).toBe(true);
    expect(pieces.some((p) => p.swap) && pieces.some((p) => !p.swap)).toBe(true);
    expect(bedPieces(18, 600, 42)).toEqual(bedPieces(18, 600, 42)); // same job = same bed
  });
  it("handles very short clips", () => {
    const { pieces } = bedPieces(3, 60, 1);
    expect(pieces.every((p) => p.from >= 0 && p.from + p.dur <= 3 + 1e-9)).toBe(true);
  });
  it("places hits like a real source: never hard left/right, small time difference, far hits nearer the middle", () => {
    const c = hitPlacement(0.5);
    expect(c.gl).toBeCloseTo(1, 2); expect(c.gr).toBeCloseTo(1, 2); expect(c.dl + c.dr).toBe(0);
    const l = hitPlacement(0), r = hitPlacement(1);
    expect(l.gr).toBeGreaterThan(0.4); expect(r.gl).toBeGreaterThan(0.4);
    expect(l.dr).toBeGreaterThan(0); expect(l.dr).toBeLessThanOrEqual(22); expect(r.dl).toBe(l.dr);
    expect(hitPlacement(0, true).gr).toBeGreaterThan(l.gr);
    expect(l.gl ** 2 + l.gr ** 2).toBeCloseTo(2, 2); // constant power
  });
  it("normalizes loudness with one gain and at most 6 dB of peak limiting", () => {
    expect(loudnessGain(-20, -8)).toEqual({ gain: 6, limit: false, over: 0 });
    const a = loudnessGain(-20, -3);
    expect(a.gain).toBe(6); expect(a.limit).toBe(true); expect(a.over).toBeCloseTo(7 - 2 + 1 - 1, 5);
    const b = loudnessGain(-24, 0);
    expect(b.over).toBe(6); expect(b.gain).toBeCloseTo(10 - 6, 5);
    expect(loudnessGain(-Infinity, -Infinity).gain).toBe(0);
  });
  it("keeps bass mono and decorrelates the highs only for wide niches", () => {
    const wide = stereoStage(masterFor("Rain Sounds"), "pre", "aout");
    expect(wide).toMatch(/acrossover=split='150 2500'/);
    expect(wide).toMatch(/c0=0.5\*c0\+0.5\*c1/);
    expect(wide).toMatch(/adecorrelate/);
    expect(wide).toMatch(/\[aout\]$/);
    const w = stereoStage(masterFor("Ear-to-Ear Whispering"), "pre", "aout");
    expect(w).not.toMatch(/adecorrelate|extrastereo/);
  });
  it("lets beds rise and fall slowly only where the niche allows it", () => {
    expect(bedDrift(0, 5)).toBe("");
    expect(bedDrift(2, 5)).toMatch(/^,volume=eval=frame:volume='pow\(10,2\*/);
    expect(bedDrift(2, 5)).not.toBe(bedDrift(2, 6));
    expect(masterFor("Brown Noise for Sleep").drift).toBe(0);
  });
});

describe("uploaded loop material", () => {
  it("tells sound events (thunder roll) from steady washes (rain)", () => {
    const rain = Array.from({ length: 200 }, (_, i) => -24 + 2 * Math.sin(i));
    const thunder = Array.from({ length: 85 }, (_, i) => (i < 10 ? -38 : i < 30 ? -14 - i * 0.3 : -38 + (85 - i) * 0.2));
    expect(isEventClip(rain)).toBe(false);
    expect(isEventClip(thunder)).toBe(true);
  });
  it("keeps event pieces whole (rise and tail intact)", () => {
    const { fade, pieces } = bedPieces(8.3, 120, 3, true);
    expect(fade).toBe(2.075);
    expect(pieces.every((p) => p.dur >= 8.3 * 0.85 - 1e-9)).toBe(true);
  });
  it("cuts silence around a clip (8.5 s sound + 8.5 s digital silence)", () => {
    const lv = [...Array(85).fill(-30), ...Array(85).fill(-Infinity)];
    expect(audibleRange(lv, 0.1)).toEqual({ start: 0, end: 8.8 });
    expect(audibleRange([-90, -90, -20, -20, -90], 0.1, 0)).toEqual({ start: 0.2, end: 0.4 });
  });
});
