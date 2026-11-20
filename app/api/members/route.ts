import { db, type Role } from "@/lib/server/db";
import { handle, json, appUrl } from "@/lib/server/http";
import { requireWs } from "@/lib/server/auth";
import { assertCanCreate } from "@/lib/server/billing";
import { createInvite } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
const ROLES: Role[] = ["Owner", "Editor", "Reviewer", "Viewer"];
export const GET = handle(async (req) => { const { ws } = await requireWs(req); return json((await db.members(ws)).map((m) => ({ id: m.user.id, name: m.user.name, email: m.user.email, role: m.role }))); });
/**
 * Owner adds / changes / removes members.
 *  - email has an account → added (or role changed / removed with role:null) immediately
 *  - no account yet       → an email invitation is created (or the link returned if SMTP is not configured)
 */
export const POST = handle(async (req) => {
  const { ws, user } = await requireWs(req, "Owner");
  const { email = "", role = "Editor" } = await req.json();
  const e = String(email).toLowerCase().trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return json({ error: "Enter a valid email" }, 400);
  if (role !== null && !ROLES.includes(role)) return json({ error: "Invalid role" }, 400);
  const target = await db.userByEmail(e);
  if (target?.id === user.id) return json({ error: "You can't change your own role" }, 400);
  if (!target) {
    if (role === null) { await db.revokeTokensFor("invite", e, ws); return json({ ok: true }); }
    const pending = await db.pendingInvites(ws);
    if (!pending.some((i) => i.email === e)) await assertCanCreate(ws, "member"); // resending doesn't take another seat
    return json({ invited: true, ...(await createInvite({ ws, email: e, role, inviter: user, appUrl: appUrl(req) })) }, 201);
  }
  if (role && !(await db.role(target.id, ws))) await assertCanCreate(ws, "member"); // only new seats count
  await db.setMember(target.id, ws, role);
  return json({ ok: true, added: !!role });
});
