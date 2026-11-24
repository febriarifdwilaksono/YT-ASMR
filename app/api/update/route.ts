import { handle, json } from "@/lib/server/http";
import { requireInstallOwner, startUpdate, updateStatus } from "@/lib/server/update";
export const dynamic = "force-dynamic";

/** GET → is there a newer version on GitHub, and how is a running update doing. ?check=1 asks GitHub now. */
export const GET = handle(async (req) => {
  await requireInstallOwner(req);
  return json(await updateStatus(req.nextUrl.searchParams.get("check") === "1"));
});

/** POST → download, build and restart into the newest version (waits for videos in progress). */
export const POST = handle(async (req) => {
  await requireInstallOwner(req);
  return json(await startUpdate(Number(process.env.PORT) || Number(req.nextUrl.port) || 3000));
});
