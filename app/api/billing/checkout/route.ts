import { requireWs } from "@/lib/server/auth";
import { handle, json, appUrl } from "@/lib/server/http";
import { createCheckout } from "@/lib/server/billing";
import { PLANS, type PlanId } from "@/lib/plans";
export const dynamic = "force-dynamic";
/** POST {plan} → { url } of a Stripe Checkout page (or the portal if already subscribed). Owner only. */
export const POST = handle(async (req) => {
  const { ws, user } = await requireWs(req, "Owner");
  const { plan } = await req.json();
  if (!PLANS.some((p) => p.id === plan)) return json({ error: "Unknown plan" }, 400);
  return json(await createCheckout(ws, plan as PlanId, user.email, appUrl(req)));
});
