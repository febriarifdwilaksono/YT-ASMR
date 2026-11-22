import { describe, it, expect } from "vitest";
import { enhanceSoundPrompt, directorSoundBrief, profileFor, CATEGORY_PROFILES, SOUND_PROMPT_MAX } from "@/lib/sound-design";
import { NICHES, CATEGORIES } from "@/lib/niches";

describe("sound design", () => {
  it("has a profile for every niche category", () => {
    for (const c of CATEGORIES) expect(CATEGORY_PROFILES[c], c).toBeTruthy();
    for (const n of NICHES.slice(0, 50)) expect(profileFor(n.name).label).toBeTruthy();
  });

  it("adds niche-specific realism descriptors within the provider limit", () => {
    const out = enhanceSoundPrompt("heavy rain on a tin roof", "Rain and Thunderstorm Sounds", "bed");
    expect(out.startsWith("heavy rain on a tin roof")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(SOUND_PROMPT_MAX);
    expect(out).toMatch(/noise floor/);
    expect(out).toMatch(/binaural|stereo/);
    expect(out).toMatch(/no music/);
  });

  it("uses one-shot language for triggers and stays short even for long inputs", () => {
    const t = enhanceSoundPrompt("single fingernail tap on a hollow wooden box", "Wood Tapping", "trigger");
    expect(t).toMatch(/transient/);
    expect(t).not.toMatch(/seamless loop/);
    const long = enhanceSoundPrompt("x".repeat(470), "Rain Sounds", "bed");
    expect(long.length).toBeLessThanOrEqual(SOUND_PROMPT_MAX);
  });

  it("does not repeat descriptors the prompt already has", () => {
    const out = enhanceSoundPrompt("soft wind, ultra-low noise floor, no hiss, no hum, no clipping, no digital artifacts", "Wind Sounds", "bed");
    expect(out.match(/noise floor/g)?.length).toBe(1);
  });

  it("director brief carries the profile, limits and terms", () => {
    const b = directorSoundBrief("Ear-to-Ear Whispering");
    expect(b).toMatch(/SOUND DESIGN BRIEF/);
    expect(b).toMatch(/Proximity effect/);
    expect(b).toMatch(new RegExp(`max ${SOUND_PROMPT_MAX}`));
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
