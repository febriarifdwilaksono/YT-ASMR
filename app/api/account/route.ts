import { NextRequest, NextResponse } from "next/server";
import { currentUser, checkPassword, COOKIE } from "@/lib/server/auth";
import { planDeletion, deleteAccount, exportData } from "@/lib/server/account";
export const dynamic = "force-dynamic";

/** GET → what deleting would do (and what blocks it). GET ?export=1 → JSON download of the user's data. */
export async function GET(req: NextRequest) {
  const u = await currentUser(req);
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (req.nextUrl.searchParams.get("export") === "1") {
    const data = await exportData(u);
    return new NextResponse(JSON.stringify(data, null, 2), { headers: {
      "Content-Type": "application/json", "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="auraflow-export-${new Date().toISOString().slice(0, 10)}.json"`,
    } });
  }
  return NextResponse.json(await planDeletion(u));
}

/** DELETE {password, confirm:"DELETE"} → permanently deletes the account (see lib/server/account.ts). */
export async function DELETE(req: NextRequest) {
  const u = await currentUser(req);
  if (!u) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { password = "", confirm = "" } = await req.json().catch(() => ({}));
  if (confirm !== "DELETE") return NextResponse.json({ error: 'Type DELETE to confirm' }, { status: 400 });
  if (!checkPassword(String(password), u.passHash)) return NextResponse.json({ error: "Password is wrong" }, { status: 403 });
  const r = await deleteAccount(u);
  if (!r.ok) return NextResponse.json({ error: "Account can't be deleted yet", blockers: r.plan.blockers }, { status: 409 });
  const res = NextResponse.json({ ok: true, deletedWorkspaces: r.plan.deleteWorkspaces.map((w) => w.name), leftWorkspaces: r.plan.leaveWorkspaces.map((w) => w.name) });
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
