import type { MetadataRoute } from "next";
export const dynamic = "force-dynamic"; // read APP_URL at request time, not build time
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.APP_URL?.replace(/\/$/, "") || "http://localhost:3000";
  return [{ url: `${base}/`, changeFrequency: "weekly", priority: 1 }];
}
