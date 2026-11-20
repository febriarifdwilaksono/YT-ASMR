import { currentUser, HttpError } from "@/lib/server/auth";
import { handle, json } from "@/lib/server/http";
import { acceptInvite } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
export const POST = handle(async (req) => {
  const u = await currentUser(req); if (!u) throw new HttpError(401, "Sign in first");
  const { token = "" } = await req.json();
  return json(await acceptInvite(String(token), u));
});
