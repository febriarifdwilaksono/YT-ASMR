import { handle, json, wsOf } from "@/lib/server/http";
import { storageHealth } from "@/lib/server/storage";
export const dynamic = "force-dynamic";
/** Which storage backend is active and whether it is reachable (shown in API & Settings). */
export const GET = handle(async (req) => { await wsOf(req, "Editor"); return json(await storageHealth()); });
