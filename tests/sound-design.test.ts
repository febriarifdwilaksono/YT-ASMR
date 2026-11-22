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
    expect(t).toMatch(/single sound with a natural decay/);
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

describe("capSoundLayers", () => {
  it("keeps at most 4 paid layers: 2 loudest beds + triggers", async () => {
    const { capSoundLayers } = await import("@/lib/sound-design");
    const aa = {
      continuous_bed: [{ n: "a", volume_db: -14 }, { n: "sig", volume_db: -6 }, { n: "c", volume_db: -10 }, { n: "d", volume_db: -20 }],
      random_triggers: ["t1", "t2", "t3", "t4", "t5", "t6"],
    };
    expect(capSoundLayers(aa)).toBe(6);
    expect(aa.continuous_bed.map((b) => b.n)).toEqual(["sig", "c"]);
    expect(aa.random_triggers).toEqual(["t1", "t2"]);
  });
  it("one bed leaves room for 3 triggers; small plans untouched", async () => {
    const { capSoundLayers } = await import("@/lib/sound-design");
    const one = { continuous_bed: [{ volume_db: -6 }], random_triggers: [1, 2, 3, 4] };
    expect(capSoundLayers(one)).toBe(1);
    expect(one.random_triggers).toEqual([1, 2, 3]);
    const small = { continuous_bed: [{ volume_db: -6 }], random_triggers: [1] };
    expect(capSoundLayers(small)).toBe(0);
  });
});
