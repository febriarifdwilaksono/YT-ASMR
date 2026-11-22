import { db } from "@/lib/server/db";
import { handle, json, wsOf } from "@/lib/server/http";
import { kieCredits } from "@/lib/server/kie";
export const dynamic = "force-dynamic";

/** GET → { credits } kie.ai balance of this workspace's key (null when no key / not reachable). Any member may see it. */
export const GET = handle(async (req) => {
  const s = await db.settings(await wsOf(req));
  return json({ credits: s.kieKey ? await kieCredits(s.kieKey).catch(() => null) : null });
});
