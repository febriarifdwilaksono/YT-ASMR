import { execFileSync } from "child_process";
// commit this build was made from, so the Update button knows what is running ("" without git, e.g. in Docker)
let commit = "";
try { commit = execFileSync("git", ["rev-parse", "HEAD"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { /* no git */ }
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
  env: { BUILD_COMMIT: commit },
  experimental: { instrumentationHook: true, serverComponentsExternalPackages: ["pg"] },
  async headers() { return [{ source: "/:path*", headers: securityHeaders }]; },
};
