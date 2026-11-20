import { handle, json, wsOf } from "@/lib/server/http";
import { computeInsights, weeklyBrief } from "@/lib/server/insights";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => {
  const ws = await wsOf(req);
  const insights = await computeInsights(ws);
  const brief = req.nextUrl.searchParams.get("brief") === "1" ? await weeklyBrief(ws, insights) : null;
  return json({ insights, brief, generatedAt: Date.now() });
});
