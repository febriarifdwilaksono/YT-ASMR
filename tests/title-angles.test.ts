import { describe, it, expect } from "vitest";
import { pickAngle, angleChoices, titleClash, fitTitle, offConcept, opening } from "@/lib/title-angles";

const channel = [
  "Heavy Rain on Cabin Porch | Deep Sleep Sounds (1 Hour)",
  "Rain on Bamboo Gazebo for Studying & Focus (2 Hours)",
  "Midnight Thunderstorm at a Pine Cabin | Insomnia Relief 2 Hours",
];

describe("title angles", () => {
  it("skips angles the channel already used", () => {
    for (let i = 0; i < 30; i++) {
      const { angle } = pickAngle(channel);
      expect(["study", "insomnia"]).not.toContain(angle.key);
      for (const c of angleChoices(channel)) expect(["study", "insomnia"]).not.toContain(c.key);
    }
    expect(new Set(angleChoices(channel).map((c) => c.key)).size).toBe(3);
  });

  it("flags look-alikes and same openings, passes distinct titles", () => {
    expect(titleClash("Heavy Rain on Cabin Porch | Sleep Sounds 2 Hours", channel)).toMatch(/same words|opens like/);
    expect(titleClash("Heavy Rain Cabin, Lantern Glow, Quiet Forest Trail, Mossy Stones", channel)).toMatch(/opens like/);
    expect(titleClash("Soft Snowfall at a Nordic Lake Hut for Unwinding After Work · 2 Hours", channel)).toBeNull();
    expect(opening("Heavy Rain on the Cabin")).toBe("heavy rain cabin");
  });

  it("fits titles into 70 characters at a word boundary, no ellipsis", () => {
    const t = fitTitle("Gentle Rain on a Japanese Ryokan Window for Calming an Overthinking Mind (2 Hours)");
    expect(t.length).toBeLessThanOrEqual(70);
    expect(t).not.toMatch(/…|\($|[|·:\-]$/);
    expect(fitTitle("Short Title")).toBe("Short Title");
  });

  it("catches titles that promise sounds or places the video doesn't have", () => {
    const concept = "steady rain on a tin roof of a mountain cabin at night, close drips on the porch rail, distant creek";
    expect(offConcept("Rain on Tin Roof Cabin for Deep Sleep · 2 Hours", concept)).toEqual([]);
    expect(offConcept("Ocean Waves & Crackling Fireplace for Sleep", concept)).toEqual(expect.arrayContaining(["ocean", "waves", "fireplace"]));
  });
});
