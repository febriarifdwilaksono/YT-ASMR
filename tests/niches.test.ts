import { describe, it, expect } from "vitest";
import { NICHES, findNiche } from "@/lib/niches";

describe("niche catalog", () => {
  it("has every niche once", () => {
    expect(NICHES.length).toBeGreaterThan(700);
    expect(new Set(NICHES.map((n) => n.name)).size).toBe(NICHES.length);
  });
  // Regression: substring matching put these in the wrong category ("owl" in "Bowls", "ear" in "Gear", "aura" in "Binaural").
  it.each([
    ["Tibetan Singing Bowls", "Sound Healing & Music"],
    ["Singing Bowl Rim Rubbing", "Sound Healing & Music"],
    ["Fishing Gear Prep", "Satisfying & Crafts"],
    ["Carpet and Rug Cleaning", "Cleaning & Restoration"],
    ["Blizzard Howling Wind", "Nature & Weather"],
    ["Steam Cleaning Upholstery", "Cleaning & Restoration"],
    ["Rain and Thunderstorm Sounds", "Nature & Weather"],
    ["Cat Purring and Pet Eating", "Animals & Pets"],
    ["Ear-to-Ear Whispering", "Whisper & Vocal"],
  ])("%s → %s", (name, cat) => expect(findNiche(name)?.category).toBe(cat));
});
