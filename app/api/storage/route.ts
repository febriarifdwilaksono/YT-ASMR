import { handle, json, wsOf } from "@/lib/server/http";
import { storageHealth } from "@/lib/server/storage";
export const dynamic = "force-dynamic";
export const GET = handle(async (req) => { await wsOf(req, "Editor"); return json(await storageHealth()); });
