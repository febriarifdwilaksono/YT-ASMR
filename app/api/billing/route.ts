import { handle, json, wsOf } from "@/lib/server/http";
import { usage, billingEnabled } from "@/lib/server/billing";
import { PLANS } from "@/lib/plans";
export const dynamic = "force-dynamic";
const fin = (n: number) => (Number.isFinite(n) ? n : null); // Infinity is not valid JSON
export const GET = handle(async (req) => {
  const u = await usage(await wsOf(req));
  return json({
    enabled: billingEnabled(), stripeReady: !!process.env.STRIPE_SECRET_KEY,
    plan: { ...u.plan, limits: Object.fromEntries(Object.entries(u.plan.limits).map(([k, v]) => [k, typeof v === "number" ? fin(v) : v])) },
    status: u.billing?.status ?? "none", cancelAtPeriodEnd: !!u.billing?.cancelAtPeriodEnd, hasCustomer: !!u.billing?.stripeCustomerId,
    reason: u.reason, periodStart: u.periodStart, periodEnd: u.periodEnd, used: u.used,
    plans: PLANS.map((p) => ({ ...p, purchasable: p.id === "free" || !!process.env[`STRIPE_PRICE_${p.id.toUpperCase()}`] })),
  });
});
