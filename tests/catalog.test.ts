import { describe, it, expect } from "vitest";
import { KIE_MODELS, tierPicks, estimateVideoCost, unitCostUsd, modelByKey } from "@/lib/kie-catalog";

describe("kie.ai catalog", () => {
  it("has unique keys and an input builder per model", () => {
    expect(new Set(KIE_MODELS.map((m) => m.key)).size).toBe(KIE_MODELS.length);
    for (const m of KIE_MODELS) expect(typeof m.input({ prompt: "p", imageUrl: "u" })).toBe("object");
  });
  it("picks the cheapest model per tier, honouring price overrides", () => {
    const balanced = tierPicks("image").find((t) => t.tier === "balanced")!;
    expect(balanced.cheapest).toBe("qwen3");
    const overridden = tierPicks("image", { "seedream-5-5": 1 }).find((t) => t.tier === "balanced")!;
    expect(overridden.cheapest).toBe("seedream-5-5");
  });
  it("prices per-second video models by clip length", () => {
    const m = modelByKey("seedance-2-5-1080")!;
    expect(unitCostUsd(m, undefined, 5)).toBeCloseTo((158 * 5) / 200);
  });
  it("estimates a video: scenes × image + scenes × clip + sound layers (thumbnail is a video frame)", () => {
    const e = estimateVideoCost({ image: "z-image", video: "kling-3-0", sound: "eleven-sfx-v2" }, 4, 2, { "eleven-sfx-v2": 2 });
    expect(e.total).toBeCloseTo(4 * 0.004 + 4 * 0.68 + 2 * 0.01);
    expect(e.complete).toBe(true);
  });
  it("marks an estimate incomplete when a price is unknown", () => {
    expect(estimateVideoCost({ sound: "eleven-sfx-v2" }, 4, 2).complete).toBe(false);
  });
});

describe("Meta Muse Image in the catalog", () => {
  it("costs $0.01 per image, is served by Meta, and doesn't displace the cheapest budget model", () => {
    const m = modelByKey("muse-image")!;
    expect(m.provider).toBe("meta");
    expect(unitCostUsd(m)).toBeCloseTo(0.01);
    expect(tierPicks("image").find((t) => t.tier === "budget")!.cheapest).toBe("z-image");
  });
});

import { estimateVideoCost as est2 } from "@/lib/kie-catalog";
import { it as it2, expect as expect2 } from "vitest";
it2("budget visuals buy no clips and use the cheapest image", () => {
  const b = est2({ image: "nano-banana-pro", video: "kling-3-0" }, 4, 0, {}, true);
  expect2(b.parts.clips).toBe(0);
  expect2(b.parts.keyframes!).toBeLessThan(0.02);
});

describe("image-to-video models that kie.ai rejects", () => {
  it("Hailuo 02 is sent without an end frame (kie fails same first+last frame)", () => {
    const input = modelByKey("hailuo-02-512")!.input({ prompt: "rain", imageUrl: "https://x/y.png" });
    expect(input).not.toHaveProperty("end_image_url");
    expect(input.image_url).toBe("https://x/y.png");
  });
  it("a saved Seedance V1 Lite selection resolves to Hailuo 02", () => {
    expect(modelByKey("seedance-lite-720")?.key).toBe("hailuo-02-512");
  });
});
