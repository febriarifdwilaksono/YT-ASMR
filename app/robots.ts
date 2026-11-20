import type { MetadataRoute } from "next";
export const dynamic = "force-dynamic"; // read APP_URL at request time, not build time
// Only the landing page is public; the app, invites and reset links must never be indexed.
export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL?.replace(/\/$/, "");
  return { rules: [{ userAgent: "*", allow: ["/$", "/welcome", "/landing/", "/terms", "/privacy"], disallow: ["/api/", "/invite/", "/reset/", "/login", "/forgot"] }], ...(base ? { sitemap: `${base}/sitemap.xml` } : {}) };
}
