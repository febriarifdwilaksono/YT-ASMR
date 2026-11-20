import { describe, it, expect } from "vitest";
import crypto from "crypto";
import { verifyStripeSignature, periodStart, periodEnd } from "@/lib/server/billing";

const SECRET = "whsec_test";
const sign = (body: string, t = Math.floor(Date.now() / 1000), secret = SECRET) =>
  `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

describe("Stripe webhook signature", () => {
  const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  it("accepts a valid signature", () => expect(verifyStripeSignature(body, sign(body), SECRET)).toBe(true));
  it("rejects a missing header", () => expect(verifyStripeSignature(body, null, SECRET)).toBe(false));
  it("rejects a different secret", () => expect(verifyStripeSignature(body, sign(body, undefined, "whsec_other"), SECRET)).toBe(false));
  it("rejects a modified body", () => expect(verifyStripeSignature(body + " ", sign(body), SECRET)).toBe(false));
  it("rejects replays older than 5 minutes", () => expect(verifyStripeSignature(body, sign(body, Math.floor(Date.now() / 1000) - 600), SECRET)).toBe(false));
  it("accepts if any of several v1 signatures matches (secret rotation)", () => {
    const t = Math.floor(Date.now() / 1000);
    const good = sign(body, t).split(",")[1];
    expect(verifyStripeSignature(body, `t=${t},v1=${"0".repeat(64)},${good}`, SECRET)).toBe(true);
  });
});

describe("usage period", () => {
  it("uses the live Stripe period for an active subscription", () => {
    const b = { plan: "pro" as const, status: "active" as const, currentPeriodStart: Date.now() - 864e5, currentPeriodEnd: Date.now() + 864e5, updatedAt: 0 };
    expect(periodStart(b)).toBe(b.currentPeriodStart);
    expect(periodEnd(b)).toBe(b.currentPeriodEnd);
  });
  it("falls back to the calendar month after cancellation (regression)", () => {
    const b = { plan: "free" as const, status: "canceled" as const, currentPeriodStart: Date.now() - 864e5, currentPeriodEnd: Date.now() + 864e5, updatedAt: 0 };
    const d = new Date();
    expect(periodStart(b)).toBe(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  });
});
