const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];
export default {
  reactStrictMode: true,
  output: "standalone", // small self-contained server for the Docker image
  // NEXT_DIST_DIR lets an update be built next to the running app (e.g. .next-new) and swapped in afterwards
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  experimental: { instrumentationHook: true, serverComponentsExternalPackages: ["pg"] },
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
};
