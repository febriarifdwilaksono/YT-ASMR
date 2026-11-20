import { defineConfig } from "vitest/config";
import path from "path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node", env: { AUTH_SECRET: "test-auth-secret-0123456789abcdef0123456789", DISABLE_ANALYTICS_SYNC: "1" } },
});
