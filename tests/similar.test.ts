import { describe, it, expect } from "vitest";
import { similarity, mostSimilar } from "@/lib/similar";

describe("look-alike titles", () => {
  it("flags the real look-alikes from the channel", () => {
    expect(similarity("Heavy Rain on Cabin Porch | Distant Thunder for Deep Sleep", "Heavy Rain on Cabin Porch & Distant Thunder | 2 Hours Sleep")).toBeGreaterThanOrEqual(0.5);
    expect(similarity("Midnight Thunderstorm at Pine Cabin | Rain Sounds for Sleep", "Midnight Thunderstorm at a Pine Cabin | Deep Sleep Rain")).toBeGreaterThanOrEqual(0.5);
  });
  it("lets clearly different videos through", () => {
    expect(similarity("Rain on Bamboo Gazebo by Pond | Binaural Sleep Sounds 2 Hrs", "Heavy Rain on Cabin Porch & Distant Thunder | 2 Hours Sleep")).toBeLessThan(0.5);
    expect(mostSimilar("Harbor Night Rain & Distant Thunder", ["Highland Rain & Soft Thunder on Slate Roof"]).score).toBeLessThan(0.5);
  });
});
