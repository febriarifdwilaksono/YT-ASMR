import { NextRequest, NextResponse } from "next/server";
import { lookupInvite } from "@/lib/server/accounts";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) { return NextResponse.json(await lookupInvite(req.nextUrl.searchParams.get("token") || "")); }
