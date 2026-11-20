import { NextRequest, NextResponse } from "next/server";
// Pages only (API routes verify the session signature themselves).
//  - "/" without a session  → public landing page (URL stays "/")
//  - any other app page     → /login
export function middleware(req: NextRequest) {
  if (req.cookies.get("af_session")?.value) return;
  if (req.nextUrl.pathname === "/") return NextResponse.rewrite(new URL("/welcome", req.url));
  return NextResponse.redirect(new URL("/login", req.url));
}
export const config = { matcher: ["/((?!login|forgot|reset|invite|welcome|terms|privacy|landing|robots.txt|sitemap.xml|api|_next|renders|favicon).*)"] };
