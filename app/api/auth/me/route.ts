import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { currentUser } from "@/lib/server/auth";
import { effectivePlan } from "@/lib/server/billing";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const u = await currentUser(req);
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const ms = await db.memberships(u.id);
  const workspaces = (await Promise.all(ms.map(async (m) => { const w = await db.workspace(m.workspaceId); return w && { ...w, plan: (await effectivePlan(w.id)).plan.name, role: m.role }; }))).filter(Boolean);
  return NextResponse.json({ user: { id: u.id, email: u.email, name: u.name }, workspaces });
}
