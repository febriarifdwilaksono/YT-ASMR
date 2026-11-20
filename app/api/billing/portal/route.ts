import { requireWs } from "@/lib/server/auth";
import { handle, json, appUrl } from "@/lib/server/http";
import { createPortal } from "@/lib/server/billing";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => { const { ws } = await requireWs(req, "Owner"); return json({ url: await createPortal(ws, appUrl(req)) }); });
