import { describe, it, expect, beforeEach, vi } from "vitest";

// secrets.ts caches its keys, so each scenario loads a fresh module with its own env.
async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  return import("@/lib/server/secrets");
}
const K1 = "a".repeat(64), K2 = "b".repeat(64);

describe("secrets at rest", () => {
  beforeEach(() => { delete process.env.SECRETS_KEY_PREVIOUS; });

  it("round-trips and never stores the plaintext", async () => {
    const s = await load({ SECRETS_KEY: K1 });
    const enc = s.encrypt("sk-ant-very-secret");
    expect(enc.startsWith("enc:v1:")).toBe(true);
    expect(enc).not.toContain("very-secret");
    expect(s.decrypt(enc)).toBe("sk-ant-very-secret");
  });

  it("uses a fresh IV each time", async () => {
    const s = await load({ SECRETS_KEY: K1 });
    expect(s.encrypt("x")).not.toBe(s.encrypt("x"));
  });

  it("passes legacy plaintext through and flags it for rewrite", async () => {
    const s = await load({ SECRETS_KEY: K1 });
    expect(s.decrypt("plain-old-key")).toBe("plain-old-key");
    expect(s.needsRewrite("plain-old-key")).toBe(true);
    expect(s.needsRewrite(s.encrypt("x"))).toBe(false);
  });

  it("returns undefined (not throw) for a wrong key or tampered value", async () => {
    const a = await load({ SECRETS_KEY: K1 });
    const enc = a.encrypt("secret");
    const tampered = enc.slice(0, -4) + (enc.endsWith("AAAA") ? "BBBB" : "AAAA");
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(a.decrypt(tampered)).toBeUndefined();
    const b = await load({ SECRETS_KEY: K2 });
    expect(b.decrypt(enc)).toBeUndefined();
    err.mockRestore();
  });

  it("decrypts with SECRETS_KEY_PREVIOUS during rotation and asks for a rewrite", async () => {
    const a = await load({ SECRETS_KEY: K1 });
    const enc = a.encrypt("rotate-me");
    const b = await load({ SECRETS_KEY: K2, SECRETS_KEY_PREVIOUS: K1 });
    expect(b.decrypt(enc)).toBe("rotate-me");
    expect(b.needsRewrite(enc)).toBe(true);
  });

  it("encrypts every secret field of settings, including nested ones, and nothing else", async () => {
    const s = await load({ SECRETS_KEY: K1 });
    const out = s.encryptSettings({
      anthropicKey: "a1", kieKey: "k1", webhookUrl: "https://hook", previewMode: true,
      notify: { telegramToken: "t1", telegramChatId: "42" },
      youtube: { c1: { refreshToken: "r1", clientId: "cid", clientSecret: "cs1", title: "Chan" } },
    });
    expect(s.isEncrypted(out.anthropicKey)).toBe(true);
    expect(s.isEncrypted(out.kieKey)).toBe(true);
    expect(s.isEncrypted(out.notify!.telegramToken)).toBe(true);
    expect(s.isEncrypted(out.youtube!.c1.refreshToken)).toBe(true);
    expect(s.isEncrypted(out.youtube!.c1.clientSecret)).toBe(true);
    expect(out.webhookUrl).toBe("https://hook");          // not a secret
    expect(out.youtube!.c1.clientId).toBe("cid");         // not a secret
    expect(out.notify!.telegramChatId).toBe("42");
    const back = s.decryptSettings(out as never);
    expect(back.youtube.c1.refreshToken).toBe("r1");
  });
});
