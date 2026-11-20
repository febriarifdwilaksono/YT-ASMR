import crypto from "crypto";
import { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { currentUser } from "@/lib/server/auth";
import { json } from "@/lib/server/http";
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const u = await currentUser(req); if (!u) return json({ error: "Not signed in" }, 401);
  const { name = "" } = await req.json().catch(() => ({}));
  if (!String(name).trim()) return json({ error: "Name required" }, 400);
  const w = await db.addWorkspace({ id: "w_" + crypto.randomBytes(5).toString("hex"), name: String(name).trim().slice(0, 60), plan: "Starter", members: 1 });
  await db.setMember(u.id, w.id, "Owner");
  return json({ ...w, role: "Owner" }, 201);
}
