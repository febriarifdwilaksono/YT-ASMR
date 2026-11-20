import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import { db } from "@/lib/server/db";
import { storageHealth } from "@/lib/server/storage";
export const dynamic = "force-dynamic";
/** For uptime monitors / Docker healthcheck. 200 when everything is reachable, 503 otherwise. No secrets in the output. */
export async function GET() {
  const t0 = Date.now();
  const check = async <T,>(fn: () => Promise<T>) => { try { await fn(); return "ok"; } catch (e) { return `fail: ${(e as Error).message.slice(0, 80)}`; } };
  const [database, storage, ffmpeg] = await Promise.all([
    check(() => db.workspaces()),
    check(async () => { const h = await storageHealth(); if (!h.ok) throw new Error(h.kind + " unreachable"); }),
    check(() => promisify(execFile)("ffmpeg", ["-version"])),
  ]);
  const ok = [database, storage, ffmpeg].every((x) => x === "ok");
  return NextResponse.json({ ok, database, storage, ffmpeg, db: db.kind, uptimeSec: Math.round(process.uptime()), ms: Date.now() - t0 }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
