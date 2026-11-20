import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => { await db.markNotificationsRead(await wsOf(req)); return json({ ok: true }); });
