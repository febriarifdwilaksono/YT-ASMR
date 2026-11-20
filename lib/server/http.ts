import { NextRequest, NextResponse } from "next/server";
import { requireWs, HttpError } from "./auth";
import type { Role } from "./db";
/** Returns the workspace id after checking the signed-in user has at least `min` role there. */
export const wsOf = async (req: NextRequest, min: Role = "Viewer") => (await requireWs(req, min)).ws;
export const json = (d: unknown, status = 200) => NextResponse.json(d, { status });
export const handle = (fn: (req: NextRequest, ctx: { params: Record<string, string> }) => Promise<Response> | Response) =>
  async (req: NextRequest, ctx: { params: Record<string, string> }) => {
    try { return await fn(req, ctx); }
    catch (e) { return json({ error: (e as Error).message }, e instanceof HttpError ? e.status : 400); }
  };
export const appUrl = (req: NextRequest) => process.env.APP_URL?.replace(/\/$/, "") || req.nextUrl.origin;
