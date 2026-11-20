import { execFileSync } from "child_process";

/**
 * Refuses to boot a production server with unsafe defaults. Each problem is printed with its fix.
 * Local experiments with `npm start` can bypass this with ALLOW_INSECURE_DEFAULTS=1 (never on a public server).
 */
export function startupChecks() {
  const prod = process.env.NODE_ENV === "production";
  const errors: string[] = [], warnings: string[] = [];
  const e = process.env;
  if (!e.AUTH_SECRET || e.AUTH_SECRET.length < 32) errors.push("AUTH_SECRET must be set to a random string of 32+ characters (openssl rand -hex 32).");
  if (!e.SEED_PASSWORD || e.SEED_PASSWORD === "demo1234" || e.SEED_PASSWORD.length < 10) errors.push("SEED_PASSWORD must be a strong password (10+ characters, not the demo one). It is the first Owner's password.");
  if (!e.SEED_EMAIL || e.SEED_EMAIL.endsWith("@auraflow.local")) errors.push("SEED_EMAIL must be your real email (first Owner account, password resets go there).");
  // A personal install on your own computer (http://localhost) is allowed; anything else must be https.
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(e.APP_URL || "");
  if (!local && !e.APP_URL?.startsWith("https://")) errors.push("APP_URL must be your public https:// address (or http://localhost:3000 for a personal install on your own computer).");
  if (local) warnings.push("Running as a local install (APP_URL is localhost): only this computer can open AuraFlow.");
  if (!e.SECRETS_KEY) warnings.push("SECRETS_KEY not set: stored API keys/tokens are encrypted with a key derived from AUTH_SECRET, so changing AUTH_SECRET would make them unreadable. Set SECRETS_KEY (openssl rand -hex 32).");
  if (!e.DATABASE_URL) warnings.push("DATABASE_URL not set: using the local JSON file. Fine for one server, use Postgres in production.");
  if (!e.SMTP_URL) warnings.push("SMTP_URL not set: invites, password resets and email alerts will not be emailed.");
  if (e.BILLING_ENABLED === "1" && (!e.STRIPE_SECRET_KEY || !e.STRIPE_WEBHOOK_SECRET)) errors.push("BILLING_ENABLED=1 needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.");
  if (!e.LEGAL_COMPANY_NAME || !e.LEGAL_CONTACT_EMAIL || !e.LEGAL_JURISDICTION) warnings.push("LEGAL_COMPANY_NAME / LEGAL_CONTACT_EMAIL / LEGAL_JURISDICTION not set: /terms and /privacy show a 'draft template' banner. Stripe and Google OAuth review need real pages.");
  if (e.STRIPE_SECRET_KEY?.startsWith("sk_test_")) warnings.push("Stripe is in TEST mode (sk_test_…). No real payments will be taken.");
  try { execFileSync("ffmpeg", ["-hide_banner", "-filters"], { stdio: "pipe" }).toString().includes("gradients") || warnings.push("ffmpeg lacks the 'gradients' filter (needs ffmpeg 6+): offline preview clips will fail."); }
  catch { errors.push("ffmpeg is not installed or not on PATH."); }

  for (const w of warnings) console.warn(`[startup] ⚠ ${w}`);
  if (!errors.length) { console.log("[startup] ✓ configuration checks passed"); return; }
  for (const x of errors) console.error(`[startup] ✗ ${x}`);
  if (prod && e.ALLOW_INSECURE_DEFAULTS !== "1") {
    console.error("[startup] Refusing to start with an unsafe production configuration. Fix the items above (see DEPLOY.md).");
    process.exit(1);
  }
  console.warn("[startup] Continuing anyway (not production, or ALLOW_INSECURE_DEFAULTS=1). Never do this on a public server.");
}
