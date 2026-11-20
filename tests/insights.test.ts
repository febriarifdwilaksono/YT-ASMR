import { describe, it, expect } from "vitest";
import { channelInsights } from "@/lib/server/insights";
import type { Channel } from "@/lib/data";

const base: Channel = {
  id: "c1", name: "Test Rain", handle: "@t", niche: "Rain and Thunderstorm Sounds", color: "", status: "Growing",
  subs: 980, watchHours: 3500, shortsViews90d: 0, views28d: 40000, rpm: 0, revenue28d: 0, cadence: "Daily · 21:00", nextUpload: "",
  uploads: 10, ctr: 5, avd: "20:00", risk: 10, language: "English (US)", persona: "",
};
const days = (views: (i: number) => number, subs = 3, min = 20000) =>
  Array.from({ length: 28 }, (_, i) => ({ d: `2026-10-${String(i + 1).padStart(2, "0")}`, v: views(i), subs, min }));
const ids = (c: Channel) => channelInsights(c, [], true).map((i) => i.id.split(":")[1]);

describe("growth insight rules", () => {
  it("flags a 55% weekly view drop as critical, citing both weeks", () => {
    const r = channelInsights({ ...base, live: true, daily: days((i) => (i < 21 ? 2000 : 900)) }, [], true).find((i) => i.id.endsWith(":drop"))!;
    expect(r.severity).toBe("critical");
    expect(r.evidence.join(" ")).toMatch(/6\.3K.*14\.0K/);
  });
  it("never claims YPP readiness from sample (non-live) data (regression)", () => {
    expect(ids({ ...base, subs: 1100, watchHours: 4200 })).not.toContain("ypp-ready");
    expect(ids({ ...base, subs: 1100, watchHours: 4200, live: true, daily: days(() => 1000) })).toContain("ypp-ready");
  });
  it("projects a YPP date from the 14-day pace on live data", () => {
    expect(ids({ ...base, live: true, daily: days(() => 1000) })).toContain("ypp-eta");
  });
  it("escalates reused-content risk", () => {
    const sev = (risk: number) => channelInsights({ ...base, risk }, [], true).find((i) => i.id.endsWith(":risk"))?.severity;
    expect(sev(10)).toBeUndefined();
    expect(sev(35)).toBe("warning");
    expect(sev(61)).toBe("critical");
  });
  it("only suggests spin-off niches that are easier than the current one", () => {
    const r = channelInsights({ ...base, live: true, status: "Monetized", rpm: 9, revenue28d: 500, daily: days(() => 1000) }, [], true);
    const spin = r.find((i) => i.id.endsWith(":expand"));
    if (spin) expect(spin.evidence.join(" ")).not.toMatch(/High competition/);
  });
  it("asks to connect YouTube when not connected", () => {
    expect(channelInsights(base, [], false).some((i) => i.id.endsWith(":connect"))).toBe(true);
  });
});
