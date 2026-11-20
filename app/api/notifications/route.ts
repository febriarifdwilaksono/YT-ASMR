import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => {
  const list = await db.notifications(await wsOf(req), 40);
  return json({ items: list.map(({ delivered, ...n }) => ({ ...n, delivered })), unread: list.filter((n) => !n.read).length });
});
