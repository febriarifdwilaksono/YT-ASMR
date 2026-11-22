import { describe, it, expect } from "vitest";
import { templateConcept, onNiche } from "@/lib/concepts";
import { NICHES } from "@/lib/niches";

describe("concept prompts", () => {
  it("template concepts always mention the niche, have the right scene count and vary", () => {
    for (const n of NICHES.filter((_, i) => i % 37 === 0)) {
      const c = templateConcept(n.name, 4, 12345);
      expect(onNiche(c, n.name), n.name).toBe(true);
      expect(c).toMatch(/4 scenes: /);
    }
    expect(templateConcept("Rain Sounds", 6, 1)).not.toBe(templateConcept("Rain Sounds", 6, 99));
    expect(templateConcept("Rain Sounds", 6, 1)).toMatch(/6 scenes: ([^,]+,){5}[^,]+\.$/);
  });

  it("rejects concepts that drift to another niche", () => {
    expect(onNiche("A cozy cabin with heavy rain on the tin roof", "Rain and Thunderstorm Sounds")).toBe(true);
    expect(onNiche("Crackling fireplace in a snowy lodge", "Rain and Thunderstorm Sounds")).toBe(false);
    expect(onNiche("Gentle whispers close to your ear", "Ear-to-Ear Whispering")).toBe(true);
  });
});
