import { describe, it, expect } from "vitest";
import { frameScore } from "@/lib/server/thumbnail";

const f = (yavg: number, low: number, high: number, sat: number, blur: number) =>
  frameScore({ "lavfi.signalstats.YAVG": yavg, "lavfi.signalstats.YLOW": low, "lavfi.signalstats.YHIGH": high, "lavfi.signalstats.SATAVG": sat, "lavfi.blur": blur });

describe("frameScore", () => {
  it("prefers a well-exposed, contrasty, colorful, sharp frame", () => {
    const good = f(110, 10, 240, 55, 2);
    expect(good).toBeGreaterThan(f(15, 0, 40, 10, 2));   // nearly black (fade-in)
    expect(good).toBeGreaterThan(f(235, 200, 255, 5, 2)); // washed out
    expect(good).toBeGreaterThan(f(110, 10, 240, 55, 11)); // blurry
    expect(good).toBeGreaterThan(f(110, 10, 240, 5, 2));  // grey
  });
});
