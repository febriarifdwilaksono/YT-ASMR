import { NextRequest, NextResponse } from "next/server";
import { verifyStripeSignature, handleStripeEvent } from "@/lib/server/billing";
export const dynamic = "force-dynamic";
/** Stripe → AuraFlow. Configure in Stripe Dashboard → Developers → Webhooks with the events listed in .env.example. */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "STRIPE_WEBHOOK_SECRET not set" }, { status: 503 });
  const raw = await req.text(); // must be the exact bytes Stripe signed
  if (!verifyStripeSignature(raw, req.headers.get("stripe-signature"), secret)) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  try {
    const result = await handleStripeEvent(JSON.parse(raw));
    return NextResponse.json({ received: true, result });
  } catch (e) {
    console.error("[stripe] webhook failed:", (e as Error).message);
    return NextResponse.json({ error: (e as Error).message }, { status: 500 }); // 5xx → Stripe retries
  }
}
