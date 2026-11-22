import { handle, json, wsOf } from "@/lib/server/http";
import { availableEncoders } from "@/lib/server/media";
export const dynamic = "force-dynamic";

/** GET → which render engines work on this server: { cpu, amd, nvidia, intel } */
export const GET = handle(async (req) => {
  await wsOf(req);
  return json(await availableEncoders());
});
