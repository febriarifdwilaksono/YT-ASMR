import crypto from "crypto";
import { db, type Billing } from "./db";
import { HttpError } from "./auth";
import { notify } from "./notify";
import { PLANS, UNLIMITED, planById, type Plan, type PlanId } from "@/lib/plans";

/**
 * Billing is OFF unless BILLING_ENABLED=1 → self-hosters running their own channels are never limited.
 * When on, limits come from the workspace's plan, which Stripe webhooks keep in sync.
 */
export const billingEnabled = () => process.env.BILLING_ENABLED === "1";
const STRIPE = () => process.env.STRIPE_API_BASE || "https://api.stripe.com";
const GRACE_DAYS = 7;

const priceFor = (plan: PlanId) => process.env[`STRIPE_PRICE_${plan.toUpperCase()}`];
const planForPrice = (priceId?: string): PlanId | undefined => PLANS.find((p) => p.id !== "free" && priceFor(p.id) === priceId)?.id;

export async function effectivePlan(ws: string): Promise<{ plan: Plan; billing?: Billing; reason?: string }> {
  if (!billingEnabled()) return { plan: UNLIMITED };
  const b = await db.billing(ws);
  if (!b || b.plan === "free") return { plan: planById("free"), billing: b };
  if (b.status === "active" || b.status === "trialing") return { plan: planById(b.plan), billing: b };
  if (b.status === "past_due" && b.pastDueSince && Date.now() - b.pastDueSince < GRACE_DAYS * 864e5)
    return { plan: planById(b.plan), billing: b, reason: `Payment failed. Update your card within ${Math.ceil((b.pastDueSince + GRACE_DAYS * 864e5 - Date.now()) / 864e5)} day(s) to keep ${planById(b.plan).name}.` };
  return { plan: planById("free"), billing: b, reason: b.status === "past_due" ? "Payment overdue: workspace moved to Free until the invoice is paid." : undefined };
}

const live = (b?: Billing) => !!b && (b.status === "active" || b.status === "trialing" || b.status === "past_due");
/** Usage window = the Stripe billing period if there is one, otherwise the current calendar month (UTC). */
export function periodStart(b?: Billing) {
  if (live(b) && b?.currentPeriodStart && b.currentPeriodEnd && b.currentPeriodEnd > Date.now()) return b.currentPeriodStart;
  const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
export function periodEnd(b?: Billing) {
  if (live(b) && b?.currentPeriodEnd && b.currentPeriodEnd > Date.now()) return b.currentPeriodEnd;
  const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

export async function usage(ws: string) {
  const { plan, billing, reason } = await effectivePlan(ws);
  const [videos, channels, members] = await Promise.all([db.countJobsSince(ws, periodStart(billing)), db.channels(ws).then((c) => c.length), db.members(ws).then((m) => m.length)]);
  return { enabled: billingEnabled(), plan, billing, reason, periodStart: periodStart(billing), periodEnd: periodEnd(billing), used: { videos, channels, members } };
}

const upgradeMsg = (what: string, plan: Plan) => `${what} You are on the ${plan.name} plan. Upgrade in Settings → Billing & Usage to unlock more.`;
/** Throws 402 when the workspace is over a limit. */
export async function assertCanCreate(ws: string, what: "video" | "channel" | "member", opts?: { resolution?: string; durationMin?: number }) {
  if (!billingEnabled()) return;
  const u = await usage(ws); const L = u.plan.limits;
  if (what === "video") {
    if (u.used.videos >= L.videosPerMonth) throw new HttpError(402, upgradeMsg(`Monthly video limit reached (${u.used.videos}/${L.videosPerMonth}).`, u.plan));
    if (opts?.resolution === "4k" && L.maxResolution !== "4k") throw new HttpError(402, upgradeMsg("4K rendering is not included in your plan.", u.plan));
    if (opts?.durationMin && opts.durationMin > L.maxDurationMin) throw new HttpError(402, upgradeMsg(`Videos longer than ${L.maxDurationMin} min are not included.`, u.plan));
  }
  if (what === "channel" && u.used.channels >= L.channels) throw new HttpError(402, upgradeMsg(`Channel project limit reached (${u.used.channels}/${L.channels}).`, u.plan));
  if (what === "member") {
    const seats = u.used.members + (await db.pendingInvites(ws)).length; // pending invites hold a seat
    if (seats >= L.members) throw new HttpError(402, upgradeMsg(`Team seat limit reached (${seats}/${L.members}, including pending invites).`, u.plan));
  }
}

/* ------------------------------------------------------------------ Stripe REST */
function form(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v as Record<string, unknown>, key, out); else out.append(key, String(v));
  }
  return out;
}
async function stripe<T = Record<string, unknown>>(method: "GET" | "POST", path: string, body?: Record<string, unknown>): Promise<T> {
  if (!process.env.STRIPE_SECRET_KEY) throw new HttpError(503, "Stripe is not configured on this server (STRIPE_SECRET_KEY).");
  const r = await fetch(`${STRIPE()}/v1/${path}`, {
    method, headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? form(body) : undefined,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, `Stripe: ${d.error?.message || r.status}`);
  return d as T;
}

export async function createCheckout(ws: string, plan: PlanId, email: string, appUrl: string) {
  const price = priceFor(plan);
  if (plan === "free" || !price) throw new HttpError(400, `No Stripe price configured for "${plan}" (STRIPE_PRICE_${plan.toUpperCase()}).`);
  const b = await db.billing(ws);
  // Already subscribed → plan changes go through the portal so proration is handled by Stripe.
  if (b?.subscriptionId && (b.status === "active" || b.status === "trialing" || b.status === "past_due")) return { url: await createPortal(ws, appUrl) };
  const s = await stripe<{ url: string }>("POST", "checkout/sessions", {
    mode: "subscription", client_reference_id: ws,
    line_items: { 0: { price, quantity: 1 } },
    ...(b?.stripeCustomerId ? { customer: b.stripeCustomerId } : { customer_email: email }),
    subscription_data: { metadata: { workspace_id: ws } }, metadata: { workspace_id: ws },
    allow_promotion_codes: "true",
    success_url: `${appUrl}/?view=settings&tab=Billing&checkout=success`, cancel_url: `${appUrl}/?view=settings&tab=Billing&checkout=cancel`,
  });
  return { url: s.url };
}

export async function createPortal(ws: string, appUrl: string) {
  const b = await db.billing(ws);
  if (!b?.stripeCustomerId) throw new HttpError(400, "This workspace has no Stripe customer yet. Choose a plan first.");
  const s = await stripe<{ url: string }>("POST", "billing_portal/sessions", { customer: b.stripeCustomerId, return_url: `${appUrl}/?view=settings&tab=Billing` });
  return s.url;
}

/* ------------------------------------------------------------------ Webhook */
/** Stripe-Signature: t=<ts>,v1=<hmac>[,v1=…]; HMAC-SHA256 over "<ts>.<raw body>" with the endpoint secret. */
export function verifyStripeSignature(raw: string, header: string | null, secret: string, toleranceSec = 300) {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]).filter((p) => p[0] === "t"));
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

type Sub = { id: string; customer: string; status: string; cancel_at_period_end: boolean; metadata?: { workspace_id?: string };
  current_period_start?: number; current_period_end?: number;
  items: { data: { price: { id: string }; current_period_start?: number; current_period_end?: number }[] } };

async function applySubscription(sub: Sub, wsHint?: string) {
  const ws = wsHint || sub.metadata?.workspace_id || (await db.workspaceByStripeCustomer(sub.customer));
  if (!ws || !(await db.workspace(ws))) return { ignored: "unknown workspace" };
  const item = sub.items?.data?.[0];
  const plan = planForPrice(item?.price?.id);
  const status: Billing["status"] = sub.status === "active" ? "active" : sub.status === "trialing" ? "trialing" : sub.status === "past_due" || sub.status === "unpaid" ? "past_due" : "canceled";
  const prev = await db.billing(ws);
  // current_period_* moved from the subscription to its items in newer Stripe API versions; read both.
  const start = sub.current_period_start ?? item?.current_period_start, end = sub.current_period_end ?? item?.current_period_end;
  const next = await db.saveBilling(ws, {
    plan: status === "canceled" ? "free" : plan ?? prev?.plan ?? "free", status,
    stripeCustomerId: sub.customer, subscriptionId: status === "canceled" ? undefined : sub.id,
    currentPeriodStart: start ? start * 1000 : undefined, currentPeriodEnd: end ? end * 1000 : undefined,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    pastDueSince: status === "past_due" ? prev?.pastDueSince ?? Date.now() : undefined,
  });
  if (prev?.plan !== next.plan) {
    await notify(ws, { kind: "billing.issue", key: `plan:${sub.id}:${next.plan}:${next.status}`, severity: next.plan === "free" ? "warning" : "success", link: "/?view=settings",
      title: next.plan === "free" ? "Subscription ended: workspace is now on Free" : `Plan changed to ${planById(next.plan).name}`,
      body: next.plan === "free" ? "Existing channels and videos are kept, but new videos are limited to the Free quota." : `New limits are active now: ${planById(next.plan).features.slice(0, 3).join(", ")}.` });
  }
  return { ws, plan: next.plan, status: next.status };
}

export async function handleStripeEvent(evt: { id: string; type: string; data: { object: Record<string, unknown> } }) {
  if (!(await db.markStripeEvent(evt.id))) return { duplicate: true };
  try { return await processEvent(evt); }
  catch (e) { await db.unmarkStripeEvent(evt.id); throw e; }
}
async function processEvent(evt: { id: string; type: string; data: { object: Record<string, unknown> } }) {
  const o = evt.data.object as Record<string, unknown>;
  switch (evt.type) {
    case "checkout.session.completed": {
      if (!o.subscription) return { ignored: "not a subscription checkout" };
      const sub = await stripe<Sub>("GET", `subscriptions/${o.subscription}`);
      return applySubscription(sub, (o.client_reference_id as string) || undefined);
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return applySubscription(o as unknown as Sub);
    case "invoice.payment_failed": {
      const ws = await db.workspaceByStripeCustomer(o.customer as string);
      if (!ws) return { ignored: "unknown customer" };
      await notify(ws, { kind: "billing.issue", key: `invoice:${o.id}`, severity: "critical", link: "/?view=settings",
        title: "Payment failed for your AuraFlow subscription", body: `Update your card in Settings → Billing & Usage within ${GRACE_DAYS} days to keep your plan.` });
      return { ws, notified: true };
    }
    default: return { ignored: evt.type };
  }
}
