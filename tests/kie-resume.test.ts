import { describe, it, expect, vi, afterEach } from "vitest";
import { runTask, type TaskSlot } from "@/lib/server/kie";
import type { KieModel } from "@/lib/kie-catalog";

const model = { key: "m", id: "m/test", name: "Test" } as KieModel;
const ok = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ code: 200, msg: "success", data }) });
const memSlot = (init?: string) => { let v = init; const s: TaskSlot & { v?: string } = { get: () => v, set: (x) => { v = x; s.v = x; } }; s.v = v; return s; };

vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 1000 });
afterEach(() => vi.unstubAllGlobals());

describe("runTask resume", { timeout: 30000 }, () => {
  it("polls a remembered task instead of creating a new one", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("createTask")) throw new Error("must not create");
      return ok({ state: "success", resultJson: JSON.stringify({ resultUrls: ["https://x/1.png"] }) });
    });
    vi.stubGlobal("fetch", fetch);
    const urls = await runTask("k", model, {}, () => {}, 1, memSlot("old-task"));
    expect(urls).toEqual(["https://x/1.png"]);
    expect(fetch.mock.calls.every(([u]) => !String(u).includes("createTask"))).toBe(true);
  });

  it("submits a new task when the remembered one failed, and records its id", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("createTask")) return ok({ taskId: "new-task" });
      if (url.includes("old-task")) return ok({ state: "fail", failMsg: "expired" });
      return ok({ state: "success", resultJson: JSON.stringify({ resultUrls: ["https://x/2.png"] }) });
    });
    vi.stubGlobal("fetch", fetch);
    const slot = memSlot("old-task");
    const urls = await runTask("k", model, {}, () => {}, 1, slot);
    expect(urls).toEqual(["https://x/2.png"]);
    expect(slot.v).toBe("new-task"); // kept until the caller has downloaded the result
  });

  it("rides out a network blip while polling a remembered task: no new (paid) task", async () => {
    let n = 0;
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("createTask")) throw new Error("must not create");
      if (n++ < 2) throw new TypeError("fetch failed"); // Wi-Fi drop
      return ok({ state: "success", resultJson: JSON.stringify({ resultUrls: ["https://x/3.png"] }) });
    });
    vi.stubGlobal("fetch", fetch);
    const slot = memSlot("old-task");
    expect(await runTask("k", model, {}, () => {}, 1, slot)).toEqual(["https://x/3.png"]);
    expect(slot.v).toBe("old-task");
  });

  it("counts cost only when a new task is created", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ok({ state: "success", resultJson: JSON.stringify({ resultUrls: ["https://x/4.png"] }) })));
    const charged = vi.fn();
    await runTask("k", model, {}, () => {}, 1, memSlot("old-task"), charged);
    expect(charged).not.toHaveBeenCalled();
  });
});
